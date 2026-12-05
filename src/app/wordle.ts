/**
 * Wordle on the device (M3): today's page, CHECK, and the marks.
 *
 * - Today's Wordle: the NYT feed for the local date (kept privately, first
 *   copy wins; it holds the answer), a page drawn on the device, a note
 *   "Wordle - YYYY-MM-DD".
 * - CHECK reads each written row as a word (rows read well; M1/M2), falls
 *   back to reading squares alone, scores the rows (src/games/wordle.ts) and
 *   shades squares with grey tiles (owner's choice, 2026-11-29), and the
 *   keyboard's keys by the letters tried (M3.2). No guess is refused
 *   (owner's choice): the dialog shows what was read.
 * - Logs never contain the answer or the guesses: only counts and timings.
 */
import {GLYPH_SETS} from '../assets/glyphs.generated';
import {WORDLE_TILES} from '../assets/templates.generated';
import {anchorMark} from '../games/mini';
import {
  judgeWordle,
  keyStates,
  wordleSummary,
  WORD_LENGTH,
  type RowReading,
  type WordleResult,
} from '../games/wordle';
import {assignStrokes, type StrokeBox} from '../ink/assign';
import {detectFrameFromMany, toPagePx} from '../ink/frame';
import {containsRect, outset, type Rect, type Size} from '../layout/geometry';
import {MANTA_PAGE} from '../layout/probe';
import {
  keyImageLayout,
  WORDLE_LAYOUT_VERSION,
  wordleLayout,
  type KeyState,
  type WordleLayout,
} from '../layout/wordle';
import {cellKey} from '../model/grid';
import {fetchUrl, wordleUrl} from '../nyt/feed';
import {FeedError, longDate} from '../nyt/mini';
import {parseWordleFeed} from '../nyt/wordle';
import type {ProbeContext} from '../probes/context';
import {describeAll, type ElementInfo} from '../probes/elements';
import {ensurePng} from '../probes/note';
import {loadOrRecoverWordle} from '../puzzles/recover';
import {keepWordleFeed, loadWordle} from '../puzzles/repository';
import {
  displayChar,
  isLetter,
  letterTokens,
  mapEntryToCells,
} from '../recognise/entries';
import {
  recogniseResilient,
  type RecogniseOutcome,
} from '../recognise/resilient';
import {recognisedText} from '../recognise/text';
import {encodeBase64} from '../render/base64';
import {GlyphLibrary} from '../render/glyphs';
import {contentId10, encodeGreyAsRgbPng} from '../render/png';
import {renderLayout} from '../render/raster';
import {localDate, noteDir, templateDir} from '../sdk/paths';
import {describe} from '../sdk/result';
import {ELEMENT_TYPE, type ElementLike} from '../sdk/types';
import {emptyState, type PuzzleState} from '../state/store';
import {setRoute} from '../ui/route';
import {askToConfirm, stoppedMessage} from './confirm';
import {
  createGeometry,
  DOT_PX,
  recognitionFailedMessage,
  resetState,
  scanMarks,
  writeMarks,
  type MarksTarget,
} from './mini';

const TAG = 'wordle';

/**
 * Solid tiles (the P6 greys). P10 on the Manta (M3.2): ink stays on top of
 * any picture, written before or after, so see-through tiles gain nothing.
 */
export const WORDLE_TILE_STYLE: 'clear' | 'solid' = 'solid';

export function wordleNotePath(date: string, root: string): string {
  return `${noteDir(root)}/Wordle - ${date}.note`;
}

export function wordleDateFromPath(
  path: string | null | undefined,
): string | null {
  const m =
    /\/Note\/SupernotePuzzles\/Wordle - (\d{4}-\d{2}-\d{2})\.note$/i.exec(
      path ?? '',
    );
  return m ? m[1] : null;
}

export function isWordleNotePath(path: string | null | undefined): boolean {
  return wordleDateFromPath(path) !== null;
}

/**
 * A Wordle page template's date and page version: "wordle-<date>-<id>" is
 * version 1 (M3.1), "wordle2-<date>-<id>" version 2 (legend and keyboard).
 */
export function wordleTemplateInfo(
  name: unknown,
): {date: string; version: number} | null {
  if (typeof name !== 'string') {
    return null;
  }
  const m = /wordle(\d*)-(\d{4}-\d{2}-\d{2})-[0-9a-f]{10}$/.exec(name);
  return m ? {date: m[2], version: m[1] ? Number(m[1]) : 1} : null;
}

export function wordleDateFromTemplate(name: unknown): string | null {
  return wordleTemplateInfo(name)?.date ?? null;
}

export function wordleTitle(date: string): string {
  return `Five letters · ${longDate(date)}`;
}

let glyphs: GlyphLibrary | null = null;

/** Draws the Wordle page for a date and saves it as a template. */
async function drawWordleTemplate(
  ctx: ProbeContext,
  date: string,
): Promise<string> {
  const t0 = ctx.now();
  glyphs ??= new GlyphLibrary(GLYPH_SETS);
  const canvas = renderLayout(
    wordleLayout(date, wordleTitle(date), MANTA_PAGE, WORDLE_LAYOUT_VERSION)
      .page,
    glyphs,
  );
  const t1 = ctx.now();
  ctx.state.heartbeat(t1);
  const png = encodeGreyAsRgbPng(canvas.pixels, canvas.width, canvas.height);
  const t2 = ctx.now();
  const root = ctx.files.externalRoot;
  const v = WORDLE_LAYOUT_VERSION > 1 ? String(WORDLE_LAYOUT_VERSION) : '';
  const path = `${templateDir(root)}/wordle${v}-${date}-${contentId10(
    png,
  )}.png`;
  await ctx.files.mkdir(templateDir(root));
  if (!(await ctx.files.exists(path))) {
    await ctx.files.writeBase64(path, encodeBase64(png));
  }
  ctx.log.info(TAG, 'page drawn', {
    drawMs: t1 - t0,
    encodeMs: t2 - t1,
    writeMs: ctx.now() - t2,
    pngKB: Math.round(png.length / 1024),
  });
  return path;
}

/** Puzzles → Play → Today's Wordle. Returns the text for the dialog. */
export async function startTodaysWordle(ctx: ProbeContext): Promise<string> {
  const date = localDate(ctx.date());
  let kept = await loadWordle(ctx, date);
  if (!kept) {
    const got = await fetchUrl(ctx, wordleUrl(date), `wordle ${date}`);
    if (got.json === null) {
      return got.status === null
        ? "Couldn't reach the NYT. Check Wi-Fi and try again."
        : `Couldn't get today's Wordle (${got.summary}).`;
    }
    try {
      const def = parseWordleFeed(got.json);
      if (def.date !== date) {
        ctx.log.warn(TAG, `asked for ${date}, got ${def.date}`);
        return "The NYT sent a different day's Wordle; try again later.";
      }
    } catch (e) {
      ctx.log.warn(
        TAG,
        `feed not playable: ${e instanceof FeedError ? e.message : 'error'}`,
      );
      return "Today's Wordle came in a shape this version doesn't know. Please send the log.";
    }
    if (!(await keepWordleFeed(ctx, date, got.json))) {
      return "Couldn't keep today's Wordle in the plugin's folder, so no note was made.";
    }
    kept = await loadWordle(ctx, date);
    if (!kept) {
      return "Couldn't read today's Wordle back. Please send the log.";
    }
  }
  const root = ctx.files.externalRoot;
  const notePath = wordleNotePath(date, root);
  await ctx.files.mkdir(noteDir(root));
  if (await ctx.files.exists(notePath)) {
    ctx.log.info(TAG, 'note exists, reopening');
  } else {
    const template = await drawWordleTemplate(ctx, date);
    const created = await ctx.sdk.createNote({
      notePath,
      template,
      mode: 0,
      isPortrait: true,
    });
    ctx.log.info(TAG, `createNote ${describe(created)}`, {notePath});
    if (!created.ok) {
      return created.code === 102
        ? 'Open any note first, then use the Puzzles button from that note.'
        : `Couldn't create the note: ${describe(created)}`;
    }
    await resetState(ctx, kept.id, notePath);
  }
  await ctx.sdk.closePluginView();
  const opened = await ctx.sdk.openNote(notePath, 0);
  ctx.log.info(TAG, `openNote ${describe(opened)}`);
  return opened.ok
    ? `${wordleTitle(date)}: write a guess in the first row, then tap CHECK.`
    : `Made "Wordle - ${date}"; open it from Note/SupernotePuzzles.`;
}

export interface WordlePage {
  path: string;
  page: number;
  size: Size;
  date: string;
  id: string;
  answer: string;
  layout: WordleLayout;
  /**
   * False when the template couldn't be read: then the page's version
   * (and so where tiles and keys go) is a guess, and nothing is drawn.
   */
  versionKnown: boolean;
}

/** The open Wordle page, or a message saying why there isn't one. */
export async function currentWordlePage(
  ctx: ProbeContext,
): Promise<WordlePage | string> {
  const pathRes = await ctx.sdk.getCurrentFilePath();
  const pageRes = await ctx.sdk.getCurrentPageNum();
  if (!pathRes.ok || !pageRes.ok) {
    return "Couldn't tell which note is open.";
  }
  const tpl = await ctx.sdk.getNotePageTemplate(pathRes.value, pageRes.value);
  const name = tpl.ok ? (tpl.value as {name?: unknown} | null)?.name : null;
  // A page added to the note has another template: it isn't the game.
  // The note's name is used only when the template can't be read.
  const info =
    typeof name === 'string'
      ? wordleTemplateInfo(name)
      : (() => {
          const d = wordleDateFromPath(pathRes.value);
          return d ? {date: d, version: WORDLE_LAYOUT_VERSION} : null;
        })();
  if (!info) {
    return 'This page is not a Wordle.';
  }
  const date = info.date;
  // A kept copy gone (an update empties the plugin's folder) is fetched again.
  const def = await loadOrRecoverWordle(ctx, date);
  if (typeof def === 'string') {
    return def;
  }
  const sizeRes = await ctx.sdk.getPageSize(pathRes.value, pageRes.value);
  const size: Size =
    sizeRes.ok && sizeRes.value?.width > 0
      ? {width: sizeRes.value.width, height: sizeRes.value.height}
      : MANTA_PAGE;
  return {
    path: pathRes.value,
    page: pageRes.value,
    size,
    date,
    id: def.id,
    answer: def.answer,
    layout: wordleLayout(date, wordleTitle(date), size, info.version),
    versionKnown: typeof name === 'string',
  };
}

export interface RowsRead {
  readings: RowReading[];
  /**
   * Our pictures on the page; for one, the folder the note reports and
   * whether it kept our file name (never the name: a key's would show a
   * letter's state).
   */
  pictures: {ours: number; folder: string | null; keepsOurName: boolean};
  strokes: number;
  calls: number;
  failures: Record<string, number>;
  ms: number;
}

/** Reads every row: as a word first, square by square if that doesn't fit. */
export async function readRows(
  ctx: ProbeContext,
  w: WordlePage,
): Promise<RowsRead | string> {
  const t0 = ctx.now();
  const elRes = await ctx.sdk.getElements(w.page, w.path);
  if (!elRes.ok) {
    return `Couldn't read the page: ${describe(elRes)}`;
  }
  const elements = elRes.value;
  try {
    const infos = await describeAll(elements);
    const strokeIdx = infos
      .filter(
        i =>
          i.type === ELEMENT_TYPE.stroke &&
          (i.layer === undefined || i.layer === 0),
      )
      .map(i => i.index);
    const frame = detectFrameFromMany(
      strokeIdx.map(i => infos[i].bounds),
      w.size,
    );
    const boxes: StrokeBox[] = [];
    for (const i of strokeIdx) {
      const b = infos[i].bounds;
      if (!b) {
        continue;
      }
      const px = toPagePx(b, frame, w.size);
      if (px.right - px.left < DOT_PX && px.bottom - px.top < DOT_PX) {
        continue; // a dot (e.g. a stray pen tap)
      }
      boxes.push({index: i, bounds: px});
    }
    const assignment = assignStrokes(boxes, w.layout.page.cells);
    let calls = 0;
    const failures: Record<string, number> = {};
    const recognise = async (
      part: ElementLike[],
    ): Promise<RecogniseOutcome> => {
      ctx.state.heartbeat(ctx.now());
      const r = await ctx.sdk.recognize(part, w.size);
      return r.ok
        ? {ok: true, text: recognisedText(r.value)}
        : {ok: false, code: r.code, message: r.message};
    };
    const run = async (part: ElementLike[]) => {
      const r = await recogniseResilient(recognise, part, {now: ctx.now});
      calls += r.calls;
      for (const f of r.failures) {
        const k = String(f.code ?? 'error');
        failures[k] = (failures[k] ?? 0) + 1;
      }
      return r;
    };
    const strokesOf = (key: string) =>
      (assignment.byCell.get(key) ?? []).map(i => elements[i]);
    const letter = (t: string | null | undefined) => {
      const ch = t ? displayChar(t) : '';
      return isLetter(ch) ? ch.toUpperCase() : null;
    };

    const readings: RowReading[] = [];
    for (let r = 0; r < w.layout.cellRects.length; r++) {
      const keys = w.layout.cellRects[r].map((_, c) =>
        cellKey({row: r, col: c}),
      );
      const hasInk = keys.map(k => assignment.byCell.has(k));
      const inked = hasInk.filter(Boolean).length;
      if (inked === 0) {
        readings.push({kind: 'empty'});
        continue;
      }
      const whole = await run(keys.flatMap(strokesOf));
      const mapped = whole.partial
        ? null
        : mapEntryToCells(letterTokens(whole.text), hasInk, whole.text);
      let letters = keys.map((_, c) => (mapped ? letter(mapped[c]) : null));
      // Squares the word didn't settle are read on their own.
      for (let c = 0; c < keys.length; c++) {
        if (hasInk[c] && letters[c] === null) {
          const single = await run(strokesOf(keys[c]));
          const t = letterTokens(single.text);
          letters[c] = t.length === 1 ? letter(t[0]) : null;
        }
      }
      letters = letters.map((l, c) => (hasInk[c] ? l : null));
      ctx.log.info(
        TAG,
        `row ${r + 1}: ${mapped ? 'read as a word' : 'read square by square'}`,
        {
          inked,
          letters: letters.filter(Boolean).length,
        },
      );
      if (inked === WORD_LENGTH && letters.every(l => l !== null)) {
        readings.push({kind: 'word', word: letters.join('')});
      } else {
        readings.push({
          kind: 'incomplete',
          read: letters.map((l, c) => l ?? (hasInk[c] ? '?' : '·')).join(''),
        });
      }
    }
    return {
      readings,
      pictures: ourPictures(w, infos),
      strokes: strokeIdx.length,
      calls,
      failures,
      ms: ctx.now() - t0,
    };
  } finally {
    ctx.sdk.recycle(elements);
  }
}

/** Same rect within 2 px on every side. */
const sameRect = (a: Rect, b: Rect) =>
  Math.abs(a.left - b.left) <= 2 &&
  Math.abs(a.top - b.top) <= 2 &&
  Math.abs(a.right - b.right) <= 2 &&
  Math.abs(a.bottom - b.bottom) <= 2;

/**
 * Our pictures are found by where they sit, not by file. The note reports
 * another path than the one we gave (M3.1 device log: CHECK never found its
 * earlier tiles by path, so they piled up), but it reads a picture's rect
 * back exactly (M0 P6). So a picture exactly on a tile square or a key is
 * ours; the owner's own pictures won't sit on those to the pixel.
 */
export function isOurPicture(w: WordlePage, i: ElementInfo): boolean {
  const b = i.bounds;
  return (
    i.type === ELEMENT_TYPE.picture &&
    b !== null &&
    (i.numInPage ?? 0) >= 1 &&
    (i.layer === undefined || i.layer === 0) &&
    (Object.values(w.layout.tileRects).some(r => sameRect(r, b)) ||
      Object.values(w.layout.keyRects).some(r => sameRect(r, b)))
  );
}

function isOurHairline(w: WordlePage, i: ElementInfo): boolean {
  return (
    i.type === ELEMENT_TYPE.geometry &&
    i.bounds !== null &&
    (i.numInPage ?? 0) >= 1 &&
    (i.layer === undefined || i.layer === 0) &&
    i.geometryType === 'straightLine' &&
    i.penType === 10 &&
    i.penColor === 0xfe &&
    containsRect(outset(w.layout.anchorZone, 4), i.bounds)
  );
}

/** Our pictures on the page, and where the note keeps one (for the log). */
export function ourPictures(
  w: WordlePage,
  infos: readonly ElementInfo[],
): RowsRead['pictures'] {
  const ours = infos.filter(i => isOurPicture(w, i));
  const path = ours.length > 0 ? String(ours[0].picturePath ?? '') : '';
  const cut = path.lastIndexOf('/');
  return {
    ours: ours.length,
    folder: ours.length > 0 ? (cut >= 0 ? path.slice(0, cut) : '') : null,
    keepsOurName: /^w(tile|key)-/.test(path.slice(cut + 1)),
  };
}

/**
 * The marks CHECK manages: tiles, keys and the hairline. With `pictures`
 * false (tidying a tap mark), only the hairline: the tiles and keys stay.
 */
export function wordleTarget(
  w: WordlePage,
  opts: {pictures?: boolean} = {},
): MarksTarget {
  const pictures = opts.pictures ?? true;
  return {
    path: w.path,
    page: w.page,
    buttons: w.layout.page.zones.map(z => outset(z.rect, 4)),
    isOurs: (i: ElementInfo) =>
      isOurHairline(w, i) || (pictures && isOurPicture(w, i)),
  };
}

export interface Tile {
  key: string;
  /** Dark: right letter, right place. Light: in the word, elsewhere. */
  dark: boolean;
}

/** The tiles a result needs. */
export function tilesFor(r: WordleResult): Tile[] {
  const out: Tile[] = [];
  for (const row of r.rows) {
    row.scores?.forEach((s, c) => {
      if (s !== 'absent') {
        out.push({
          key: cellKey({row: row.index, col: c}),
          dark: s === 'correct',
        });
      }
    });
  }
  return out;
}

const keyPaths = new Map<string, string>();

function keyImage(letter: string, state: KeyState, size: Size): Uint8Array {
  glyphs ??= new GlyphLibrary(GLYPH_SETS);
  const c = renderLayout(keyImageLayout(letter, state, size), glyphs);
  return encodeGreyAsRgbPng(c.pixels, c.width, c.height);
}

/**
 * A key picture's id: its content, nothing else. The file sits in shared
 * storage, so its name must not say which letter it is or how it's shaded
 * (privacy review, M3.5).
 */
export function keyImageId(
  letter: string,
  state: KeyState,
  size: Size,
): string {
  return contentId10(keyImage(letter, state, size));
}

/** A shaded key's picture, drawn on the device once and kept. */
async function keyPng(
  ctx: ProbeContext,
  letter: string,
  state: KeyState,
  rect: Rect,
): Promise<string> {
  const size = {width: rect.right - rect.left, height: rect.bottom - rect.top};
  const k = `${letter}-${state}-${size.width}x${size.height}`;
  const hit = keyPaths.get(k);
  if (hit && (await ctx.files.exists(hit))) {
    return hit;
  }
  const png = keyImage(letter, state, size);
  const root = ctx.files.externalRoot;
  const path = `${templateDir(root)}/wkey-${contentId10(png)}.png`;
  if (!(await ctx.files.exists(path))) {
    await ctx.files.mkdir(templateDir(root));
    await ctx.files.writeBase64(path, encodeBase64(png));
  }
  keyPaths.set(k, path);
  return path;
}

/** For tests: forget the key pictures made so far. */
export function clearKeyCache(): void {
  keyPaths.clear();
}

/**
 * The new marks: tiles, shaded keys (version 2 pages) and the hairline.
 * All or nothing: a mark that can't be made would be lost from the page.
 */
async function createMarks(
  ctx: ProbeContext,
  w: WordlePage,
  tiles: readonly Tile[],
  keys: Record<string, KeyState>,
): Promise<ElementLike[]> {
  const created: ElementLike[] = [];
  const add = async (path: string, rect: Rect): Promise<boolean> => {
    const el = await ctx.sdk.createPictureElement(path, rect, w.page);
    if (!el.ok) {
      // The code only: a message could name the file.
      ctx.log.warn(TAG, `createPictureElement failed (${el.code ?? '-'})`);
      return false;
    }
    created.push(el.value);
    return true;
  };
  try {
    const dark = await ensurePng(
      ctx,
      WORDLE_TILES[`${WORDLE_TILE_STYLE}-dark`],
    );
    const light = await ensurePng(
      ctx,
      WORDLE_TILES[`${WORDLE_TILE_STYLE}-light`],
    );
    for (const t of tiles) {
      if (!(await add(t.dark ? dark : light, w.layout.tileRects[t.key]))) {
        ctx.sdk.recycle(created);
        return [];
      }
    }
    for (const [letter, state] of Object.entries(keys)) {
      const rect = w.layout.keyRects[letter];
      if (!rect) {
        continue; // version 1 page: no keyboard
      }
      ctx.state.heartbeat(ctx.now());
      if (!(await add(await keyPng(ctx, letter, state, rect), rect))) {
        ctx.sdk.recycle(created);
        return [];
      }
    }
  } catch (e) {
    ctx.log.warn(TAG, `marks: ${e instanceof Error ? e.name : 'error'}`);
    ctx.sdk.recycle(created);
    return [];
  }
  // The hairline keeps the batch non-empty when nothing is shaded.
  created.push(
    ...(await createGeometry(ctx, w.page, anchorMark(w.layout.anchorZone))),
  );
  return created;
}

/** CHECK on a Wordle page. Returns the text for the dialog. */
export async function checkWordle(ctx: ProbeContext): Promise<string> {
  const w = await currentWordlePage(ctx);
  if (typeof w === 'string') {
    return w;
  }
  const read = await readRows(ctx, w);
  if (typeof read === 'string') {
    return read;
  }
  const failed = Object.values(read.failures).reduce((a, b) => a + b, 0);
  if (read.calls > 0 && failed >= read.calls) {
    ctx.log.warn(TAG, 'every recognition call failed', read.failures);
    return recognitionFailedMessage(read.failures);
  }
  let state: PuzzleState;
  // A state that couldn't be loaded is not saved over (it may only be
  // unreadable for now).
  let loaded = true;
  try {
    state = await ctx.store.load(w.id, w.path);
  } catch (e) {
    ctx.log.warn(TAG, `state: ${e instanceof Error ? e.name : 'error'}`);
    state = emptyState(w.id, w.path);
    loaded = false;
  }
  // Before anything is judged: rows read differently from what the owner
  // last confirmed (new or rewritten) are shown for a yes/no.
  const pending = read.readings.flatMap((r, i) =>
    r.kind === 'word' && state.confirmed[`row${i + 1}`] !== r.word
      ? [{row: i + 1, word: r.word}]
      : [],
  );
  if (pending.length > 0) {
    const answer = await askToConfirm(
      ctx,
      pending.map(p => `Row ${p.row}: ${p.word}`),
    );
    ctx.log.info(TAG, 'asked to confirm', {rows: pending.length, answer});
    if (answer !== 'check') {
      return stoppedMessage(answer);
    }
    for (const p of pending) {
      state.confirmed[`row${p.row}`] = p.word;
    }
  }
  const result = judgeWordle(read.readings, w.answer, ctx.date().getTime());
  const keys = keyStates(result);
  // Counts only: the guesses, the keys' letters and the answer stay out.
  ctx.log.info(TAG, 'rows scored', {
    rows: result.rows.map(row =>
      row.scores
        ? `${row.scores.filter(s => s === 'correct').length}+${
            row.scores.filter(s => s === 'present').length
          }`
        : row.reading.kind,
    ),
    solvedAt: result.solvedAt,
    keys: Object.keys(keys).length,
    page: w.layout.version,
    // Our pictures already there, and the path the note reports for one.
    pictures: read.pictures,
  });
  // Unknown page version: tiles and keys could land where a later CHECK
  // can't find them, so the page is left alone (review, M3.5).
  const outcome = w.versionKnown
    ? await writeMarks(
        ctx,
        wordleTarget(w),
        () => createMarks(ctx, w, tilesFor(result), keys),
        {verify: true},
      )
    : 'unknown page';
  if (loaded) {
    try {
      state.checks += 1;
      if (result.solvedAt !== null && state.solvedAt === null) {
        state.solvedAt = result.at;
      }
      await ctx.store.save(state);
    } catch (e) {
      ctx.log.warn(TAG, `state: ${e instanceof Error ? e.name : 'error'}`);
    }
  }
  ctx.log.info(TAG, 'check done', {
    calls: read.calls,
    failures: read.failures,
    ms: read.ms,
    strokes: read.strokes,
    marked: outcome,
  });
  const summary = wordleSummary(result);
  return outcome === 'done'
    ? summary
    : outcome === 'unverified'
    ? `${summary}\n(Some shading may not have landed; tap CHECK again.)`
    : outcome === 'unknown page'
    ? `${summary}\n(Couldn't tell which page layout this is, so the shading wasn't updated; tap CHECK again.)`
    : `${summary}\n(Couldn't update the shading on the page.)`;
}

/**
 * After the answer screen closes: tidies the tap mark the REVEAL tap left.
 * Tiles and keys stay as they are. Does nothing unless `expectedPath` is
 * still the open note.
 */
export async function tidyWordleTapMarks(
  ctx: ProbeContext,
  expectedPath: string,
): Promise<string> {
  const w = await currentWordlePage(ctx);
  if (typeof w === 'string') {
    return w;
  }
  if (w.path !== expectedPath) {
    return 'A different note is open now; its page was left alone.';
  }
  if (!w.versionKnown) {
    return "Couldn't tell which page layout this is; the page was left alone.";
  }
  const t = wordleTarget(w, {pictures: false});
  const found = await scanMarks(ctx, t);
  if (!found || found.dots === 0) {
    return 'No tap marks to tidy.';
  }
  const outcome = await writeMarks(
    ctx,
    t,
    () => createGeometry(ctx, w.page, anchorMark(w.layout.anchorZone)),
    {onlyIfTapMarks: true, verify: true},
  );
  return outcome === 'done' || outcome === 'unverified'
    ? 'Tidied the tap marks.'
    : outcome === 'no tap marks'
    ? 'No tap marks to tidy.'
    : "Couldn't tidy the tap marks.";
}

/** REVEAL on a Wordle page: the answer screen (finger only, with a confirm). */
export async function openWordleReveal(ctx: ProbeContext): Promise<void> {
  const w = await currentWordlePage(ctx);
  if (typeof w === 'string') {
    // Say why REVEAL did nothing (e.g. the puzzle couldn't be downloaded).
    ctx.log.warn(TAG, 'reveal: no Wordle page');
    await ctx.sdk.showDialog(w, false);
    return;
  }
  setRoute({
    screen: 'wordle-reveal',
    date: w.date,
    notePath: w.path,
    nonce: ctx.now(),
  });
  const shown = await ctx.sdk.showPluginView();
  ctx.log.info(TAG, `reveal screen: showPluginView ${describe(shown)}`);
}

/** Records that the answer was shown (once confirmed). Returns the answer. */
export async function revealWordle(
  ctx: ProbeContext,
  date: string,
  notePath: string,
): Promise<string | null> {
  const def = await loadOrRecoverWordle(ctx, date);
  if (typeof def === 'string') {
    return null;
  }
  try {
    const state = await ctx.store.load(def.id, notePath);
    state.revealed = [...new Set([...state.revealed, 'answer'])];
    await ctx.store.save(state);
  } catch (e) {
    ctx.log.warn(TAG, `state: ${e instanceof Error ? e.name : 'error'}`);
  }
  ctx.log.info(TAG, 'answer shown');
  return def.answer;
}
