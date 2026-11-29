/**
 * Wordle on the device (M3): today's page, CHECK, and the marks.
 *
 * - Today's Wordle: the NYT feed for the local date (kept privately, first
 *   copy wins; it holds the answer), a page drawn on the device, a note
 *   "Wordle - YYYY-MM-DD".
 * - CHECK reads each written row as a word (rows read well; M1/M2), falls
 *   back to reading squares alone, scores the rows (src/games/wordle.ts) and
 *   shades squares with grey tiles (owner's choice, 2026-11-29). No guess is
 *   refused (owner's choice): the dialog shows what was read.
 * - Logs never contain the answer or the guesses: only counts and timings.
 */
import {GLYPH_SETS} from '../assets/glyphs.generated';
import {WORDLE_TILES} from '../assets/templates.generated';
import {anchorMark} from '../games/mini';
import {
  judgeWordle,
  wordleSummary,
  WORD_LENGTH,
  type RowReading,
  type WordleResult,
} from '../games/wordle';
import {assignStrokes, type StrokeBox} from '../ink/assign';
import {detectFrameFromMany, toPagePx} from '../ink/frame';
import {containsRect, outset, type Rect, type Size} from '../layout/geometry';
import {MANTA_PAGE} from '../layout/probe';
import {wordleLayout, type WordleLayout} from '../layout/wordle';
import {cellKey} from '../model/grid';
import {fetchUrl, wordleUrl} from '../nyt/feed';
import {FeedError, longDate} from '../nyt/mini';
import {parseWordleFeed} from '../nyt/wordle';
import type {ProbeContext} from '../probes/context';
import {describeAll, type ElementInfo} from '../probes/elements';
import {ensurePng} from '../probes/note';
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
import {setRoute} from '../ui/route';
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
 * Solid tiles (the P6 greys) or see-through ones (black with alpha: the same
 * greys on white, ink stays black). Pending P10 on the device.
 */
export const WORDLE_TILE_STYLE: 'clear' | 'solid' = 'clear';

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

export function wordleDateFromTemplate(name: unknown): string | null {
  if (typeof name !== 'string') {
    return null;
  }
  const m = /wordle-(\d{4}-\d{2}-\d{2})-[0-9a-f]{10}$/.exec(name);
  return m ? m[1] : null;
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
    wordleLayout(date, wordleTitle(date)).page,
    glyphs,
  );
  const t1 = ctx.now();
  ctx.state.heartbeat(t1);
  const png = encodeGreyAsRgbPng(canvas.pixels, canvas.width, canvas.height);
  const t2 = ctx.now();
  const root = ctx.files.externalRoot;
  const path = `${templateDir(root)}/wordle-${date}-${contentId10(png)}.png`;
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
  const date =
    typeof name === 'string'
      ? wordleDateFromTemplate(name)
      : wordleDateFromPath(pathRes.value);
  if (!date) {
    return 'This page is not a Wordle.';
  }
  const def = await loadWordle(ctx, date);
  if (!def) {
    return "This Wordle isn't kept on the device any more; open Today's Wordle again.";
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
    layout: wordleLayout(date, wordleTitle(date), size),
  };
}

export interface RowsRead {
  readings: RowReading[];
  /** Pictures sitting on a tile square: all, and those we recognise as ours. */
  tilePictures: {onTiles: number; ours: number; example: string | null};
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
      tilePictures: tilePictures(w, infos),
      strokes: strokeIdx.length,
      calls,
      failures,
      ms: ctx.now() - t0,
    };
  } finally {
    ctx.sdk.recycle(elements);
  }
}

const OUR_TILE = /\/wtile-[a-z-]+-[0-9a-f]{10}\.png$/;

const onTile = (w: WordlePage, b: Rect) =>
  Object.values(w.layout.tileRects).some(
    t =>
      Math.abs(b.left - t.left) <= 2 &&
      Math.abs(b.top - t.top) <= 2 &&
      Math.abs(b.right - t.right) <= 2 &&
      Math.abs(b.bottom - t.bottom) <= 2,
  );

/**
 * Pictures exactly on tile squares, and how many of them we recognise by
 * their file. If the note reports another path for our tiles than the one
 * we gave (not yet measured on the device), CHECK must not stack new tiles
 * on old ones. `example` is one such path with the folder kept, for the log
 * (our own tile files; nothing about the answer).
 */
export function tilePictures(
  w: WordlePage,
  infos: readonly ElementInfo[],
): RowsRead['tilePictures'] {
  const on = infos.filter(
    i =>
      i.type === ELEMENT_TYPE.picture &&
      i.bounds !== null &&
      (i.layer === undefined || i.layer === 0) &&
      onTile(w, i.bounds),
  );
  const ours = on.filter(i => OUR_TILE.test(i.picturePath ?? ''));
  const other = on.find(i => !OUR_TILE.test(i.picturePath ?? ''));
  return {
    onTiles: on.length,
    ours: ours.length,
    example: other ? String(other.picturePath ?? '(none)') : null,
  };
}

export function wordleTarget(w: WordlePage): MarksTarget {
  const tiles = Object.values(w.layout.tileRects).map(r => outset(r, 4));
  const anchor = outset(w.layout.anchorZone, 4);
  return {
    path: w.path,
    page: w.page,
    buttons: w.layout.page.zones.map(z => outset(z.rect, 4)),
    isOurs: (i: ElementInfo) =>
      i.bounds !== null &&
      (i.numInPage ?? 0) >= 1 &&
      (i.layer === undefined || i.layer === 0) &&
      ((i.type === ELEMENT_TYPE.picture &&
        OUR_TILE.test(i.picturePath ?? '') &&
        tiles.some(t => containsRect(t, i.bounds as Rect))) ||
        (i.type === ELEMENT_TYPE.geometry &&
          i.geometryType === 'straightLine' &&
          i.penType === 10 &&
          i.penColor === 0xfe &&
          containsRect(anchor, i.bounds))),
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

/**
 * The tiles already on the page (our pictures, by square), so tidying a tap
 * mark can redraw them as they are: the page is the source of truth.
 */
export function tilesOnPage(
  w: WordlePage,
  ours: readonly ElementInfo[],
): Tile[] {
  const out: Tile[] = [];
  for (const i of ours) {
    const m = /\/wtile-[a-z]+-(dark|light)-[0-9a-f]{10}\.png$/.exec(
      i.picturePath ?? '',
    );
    if (!m || !i.bounds) {
      continue;
    }
    const b = i.bounds;
    const key = Object.keys(w.layout.tileRects).find(k =>
      containsRect(outset(w.layout.tileRects[k], 4), b),
    );
    if (key && !out.some(t => t.key === key)) {
      out.push({key, dark: m[1] === 'dark'});
    }
  }
  return out;
}

async function createTiles(
  ctx: ProbeContext,
  w: WordlePage,
  tiles: readonly Tile[],
): Promise<ElementLike[]> {
  const dark = await ensurePng(ctx, WORDLE_TILES[`${WORDLE_TILE_STYLE}-dark`]);
  const light = await ensurePng(
    ctx,
    WORDLE_TILES[`${WORDLE_TILE_STYLE}-light`],
  );
  const created: ElementLike[] = [];
  for (const t of tiles) {
    const el = await ctx.sdk.createPictureElement(
      t.dark ? dark : light,
      w.layout.tileRects[t.key],
      w.page,
    );
    if (!el.ok) {
      // All or nothing: a lost tile would also be lost from the page.
      ctx.log.warn(TAG, `createPictureElement ${describe(el)}`);
      ctx.sdk.recycle(created);
      return [];
    }
    created.push(el.value);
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
  const tp = read.tilePictures;
  if (tp.onTiles > tp.ours) {
    // Our earlier tiles aren't recognised: adding more would stack them.
    ctx.log.warn(TAG, 'tiles on the page not recognised as ours', tp);
    return "The shading from the last CHECK wasn't recognised, so none was added. Please send the log.";
  }
  const result = judgeWordle(read.readings, w.answer, ctx.date().getTime());
  // Counts only: the guesses and the answer stay out of the log.
  ctx.log.info(TAG, 'rows scored', {
    rows: result.rows.map(row =>
      row.scores
        ? `${row.scores.filter(s => s === 'correct').length}+${
            row.scores.filter(s => s === 'present').length
          }`
        : row.reading.kind,
    ),
    solvedAt: result.solvedAt,
  });
  const outcome = await writeMarks(
    ctx,
    wordleTarget(w),
    () => createTiles(ctx, w, tilesFor(result)),
    {verify: true},
  );
  try {
    const state = await ctx.store.load(w.id, w.path);
    state.checks += 1;
    if (result.solvedAt !== null && state.solvedAt === null) {
      state.solvedAt = result.at;
    }
    await ctx.store.save(state);
  } catch (e) {
    ctx.log.warn(TAG, `state: ${e instanceof Error ? e.name : 'error'}`);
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
    : `${summary}\n(Couldn't update the shading on the page.)`;
}

/**
 * After the answer screen closes: tidies the tap mark the REVEAL tap left,
 * redrawing the tiles that are on the page now. Does nothing unless
 * `expectedPath` is still the open note.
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
  const t = wordleTarget(w);
  const found = await scanMarks(ctx, t);
  if (!found || found.dots === 0) {
    return 'No tap marks to tidy.';
  }
  const tiles = tilesOnPage(w, found.ours);
  const outcome = await writeMarks(ctx, t, () => createTiles(ctx, w, tiles), {
    onlyIfTapMarks: true,
    verify: true,
  });
  return outcome === 'done'
    ? 'Tidied the tap marks.'
    : outcome === 'unverified'
    ? 'Tidied the tap marks; some shading may be missing (tap CHECK to redraw it).'
    : outcome === 'no tap marks'
    ? 'No tap marks to tidy.'
    : "Couldn't tidy the tap marks.";
}

/** REVEAL on a Wordle page: the answer screen (finger only, with a confirm). */
export async function openWordleReveal(ctx: ProbeContext): Promise<void> {
  const w = await currentWordlePage(ctx);
  if (typeof w === 'string') {
    ctx.log.warn(TAG, `reveal: ${w}`);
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
  const def = await loadWordle(ctx, date);
  if (!def) {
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
