/**
 * Wordle on the device (M3): today's page, CHECK, and the marks.
 *
 * - Today's Wordle: the NYT feed for the local date (kept privately, first
 *   copy wins; it holds the answer), a page drawn on the device, a note
 *   "Wordle - YYYY-MM-DD".
 * - CHECK reads each written row as a word (rows read well; M1/M2), falls
 *   back to reading squares alone, scores the rows (src/games/wordle.ts),
 *   prints each scored guess in its squares on the square's grey and takes
 *   the owner's ink out (owner, 2026-12-08: a checked guess can't be
 *   changed), and shades the keyboard's keys by the letters tried (M3.2).
 * - A new guess must be in the NYT's word list, as on the web game (owner,
 *   2026-12-10; src/puzzles/wordlist.ts): one that isn't is left unscored,
 *   unprinted and inked, and the dialog says so. The answer is always
 *   taken. Without a list (it couldn't be downloaded), guesses are taken
 *   and the question before CHECK says they weren't checked.
 * - One guess per CHECK (owner, build 1115): rows written ahead wait, unread,
 *   for the CHECKs after. No REVEAL: when the sixth guess misses, CHECK's
 *   dialog shows the word.
 * - HARD MODE (page version 3, owner, build 1115): the web game's rules
 *   (src/games/wordle.ts). It is on while our picture covers the printed
 *   button, so the page keeps the setting. It can be turned on only before
 *   the first guess is printed, and off at any time.
 * - Logs never contain the answer or the guesses: only counts and timings.
 */
import {GLYPH_SETS} from '../assets/glyphs.generated';
import {anchorMark} from '../games/mini';
import type {InkStroke} from '../games/ticks';
import {
  judgeWordle,
  keyStates,
  settleWithList,
  wordleSummary,
  WORD_LENGTH,
  type LetterScore,
  type RowReading,
  type WordleResult,
} from '../games/wordle';
import {assignStrokes, type StrokeBox} from '../ink/assign';
import {detectFrameFromMany, toPagePx} from '../ink/frame';
import {containsRect, outset, type Rect, type Size} from '../layout/geometry';
import {MANTA_PAGE} from '../layout/page';
import {
  hardModeImageLayout,
  keyImageLayout,
  TILE_GREY,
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
import {loadOrRecoverWordle} from '../puzzles/recover';
import {keepWordleFeed, loadWordle} from '../puzzles/repository';
import {wordleWordList} from '../puzzles/wordlist';
import {
  displayChar,
  isLetter,
  letterOptions,
  letterTokens,
  mapEntryToCells,
} from '../recognise/entries';
import {
  recogniseResilient,
  type RecogniseOutcome,
} from '../recognise/resilient';
import {recognisedText} from '../recognise/text';
import {encodeBase64} from '../render/base64';
import {capitalCanvas} from '../render/capital';
import {GlyphLibrary} from '../render/glyphs';
import {contentId10, encodeGreyAsRgbPng} from '../render/png';
import {renderLayout} from '../render/raster';
import {gameNoteOf, gameNotePath, localDate, templateDir} from '../sdk/paths';
import {describe} from '../sdk/result';
import {ELEMENT_TYPE, type ElementLike} from '../sdk/types';
import type {PuzzleState} from '../state/store';
import {askToConfirm, stoppedMessage} from './confirm';
import {
  createGeometry,
  DOT_PX,
  recognitionFailedMessage,
  resetState,
  scanMarks,
  writeMarks,
  type MarksOutcome,
  type MarksTarget,
} from './mini';
import {
  createGameNote,
  existingGameNote,
  openItYourself,
  sayOverNote,
  type GameNoteKey,
} from './notes';

const TAG = 'wordle';

/** Where today's Wordle note goes (Document/Games/Daily Puzzles/<date>/Wordle.note). */
export function wordleNotePath(date: string, root: string): string {
  return gameNotePath('Wordle', date, root);
}

/** A Wordle note's date, from its path (its day's folder, or the old name). */
export function wordleDateFromPath(
  path: string | null | undefined,
): string | null {
  const n = gameNoteOf(path);
  return n?.game === 'Wordle' ? n.key : null;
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
  const png = encodeGreyAsRgbPng(
    canvas.pixels,
    canvas.width,
    canvas.height,
    canvas.changed,
  );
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
export function startTodaysWordle(ctx: ProbeContext): Promise<string> {
  return startWordle(ctx, localDate(ctx.date()));
}

/**
 * Puzzles → another day → Wordle (owner, 2026-12-13): that date's Wordle,
 * kept or fetched by date, in that date's folder. Returns the text for the
 * dialog.
 */
export function startEarlierWordle(
  ctx: ProbeContext,
  date: string,
): Promise<string> {
  const today = localDate(ctx.date());
  ctx.log.info(TAG, 'earlier Wordle', {date, today});
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) {
    return Promise.resolve("There's no Wordle for that day yet.");
  }
  return startWordle(ctx, date);
}

async function startWordle(ctx: ProbeContext, date: string): Promise<string> {
  const isToday = date === localDate(ctx.date());
  const name = isToday ? "today's Wordle" : `the Wordle for ${longDate(date)}`;
  const Name = name.charAt(0).toUpperCase() + name.slice(1);
  let kept = await loadWordle(ctx, date);
  if (!kept) {
    const got = await fetchUrl(ctx, wordleUrl(date), `wordle ${date}`);
    if (got.json === null) {
      return got.status === null
        ? "Couldn't reach the NYT. Check Wi-Fi and try again."
        : `Couldn't get ${name} (${got.summary}).`;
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
      return `${Name} came in a shape this version doesn't know. Please send the log.`;
    }
    if (!(await keepWordleFeed(ctx, date, got.json))) {
      return `Couldn't keep ${name} in the plugin's folder, so no note was made.`;
    }
    kept = await loadWordle(ctx, date);
    if (!kept) {
      return `Couldn't read ${name} back. Please send the log.`;
    }
  }
  // The guesses CHECK takes: downloaded now if there is none or it's over a
  // week old. Play goes on without it (CHECK says so).
  await wordleWordList(ctx, 'if-stale');
  const root = ctx.files.externalRoot;
  const key: GameNoteKey = {game: 'Wordle', date, oldKey: date};
  let notePath = await existingGameNote(ctx, key);
  if (notePath !== null) {
    ctx.log.info(TAG, 'note exists, reopening');
  } else {
    const template = await drawWordleTemplate(ctx, date);
    const created = await createGameNote(ctx, key, template);
    if ('message' in created) {
      return created.message;
    }
    notePath = created.path;
    await resetState(ctx, kept.id, notePath);
  }
  await ctx.sdk.closePluginView();
  const opened = await ctx.sdk.openNote(notePath, 0);
  ctx.log.info(TAG, `openNote ${describe(opened)}`);
  return opened.ok
    ? `${wordleTitle(date)}: write a guess in the first row, then tap CHECK.`
    : await sayOverNote(ctx, openItYourself(notePath, root));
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
   * Rows printed by an earlier CHECK: our pictures on all five squares and
   * the word the owner confirmed for the row. Read from the saved game, not
   * the page: ink written there since is left out.
   */
  printed: boolean[];
  /**
   * Rows with our pictures on all five squares but no saved word (the saved
   * game was lost): read as empty, and their pictures are left as they are.
   */
  unknownPrinted: number[];
  /**
   * Our pictures on the page; for one, the folder the note reports and
   * whether it kept our file name (never the name: a key's would show a
   * letter's state).
   */
  pictures: {ours: number; folder: string | null; keepsOurName: boolean};
  /**
   * With `oneNew`: rows written but not read, after the first new one. They
   * read as empty, and wait for the CHECKs after.
   */
  waiting: number[];
  /** HARD MODE is on: our picture covers the printed button. */
  hard: boolean;
  strokes: number;
  calls: number;
  failures: Record<string, number>;
  ms: number;
}

/**
 * Reads every row: as a word first, square by square if that doesn't fit.
 * A row printed by an earlier CHECK isn't read: its word is the one the
 * owner confirmed (`confirmed`, the saved game's "rowN" words).
 */
export interface ReadOptions {
  /**
   * The word list (Wordle's guesses): a full row it doesn't have is read
   * again square by square, and the list chooses between the readings.
   */
  inList?: (word: string) => boolean;
  /**
   * Read only the first row written since the last print (one guess per
   * CHECK): the written rows after it wait (RowsRead.waiting).
   */
  oneNew?: boolean;
}

export async function readRows(
  ctx: ProbeContext,
  w: WordlePage,
  confirmed: Readonly<Record<string, string>> = {},
  opts: ReadOptions = {},
): Promise<RowsRead | string> {
  const t0 = ctx.now();
  const elRes = await ctx.sdk.getElements(w.page, w.path);
  if (!elRes.ok) {
    return `Couldn't read the page: ${describe(elRes)}`;
  }
  const elements = elRes.value;
  try {
    const infos = await describeAll(elements);
    const pictured = new Set(
      Object.entries(w.layout.tileRects)
        .filter(([, rect]) =>
          infos.some(
            i =>
              isOurPicture(w, i) &&
              i.bounds !== null &&
              sameRect(rect, i.bounds),
          ),
        )
        .map(([k]) => k),
    );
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
    const printed: boolean[] = [];
    const unknownPrinted: number[] = [];
    const waiting: number[] = [];
    let newRead = false;
    for (let r = 0; r < w.layout.cellRects.length; r++) {
      const keys = w.layout.cellRects[r].map((_, c) =>
        cellKey({row: r, col: c}),
      );
      const word = confirmed[`row${r + 1}`];
      if (keys.every(k => pictured.has(k))) {
        if (typeof word === 'string' && word.length === WORD_LENGTH) {
          readings.push({kind: 'word', word});
          printed.push(true);
        } else {
          readings.push({kind: 'empty'});
          printed.push(false);
          unknownPrinted.push(r);
        }
        continue;
      }
      printed.push(false);
      const hasInk = keys.map(k => assignment.byCell.has(k));
      const inked = hasInk.filter(Boolean).length;
      if (inked === 0) {
        readings.push({kind: 'empty'});
        continue;
      }
      if (opts.oneNew && newRead) {
        readings.push({kind: 'empty'});
        waiting.push(r);
        continue;
      }
      newRead = true;
      const whole = await run(keys.flatMap(strokesOf));
      const mapped = whole.partial
        ? null
        : mapEntryToCells(letterTokens(whole.text), hasInk, whole.text);
      let letters = keys.map((_, c) => (mapped ? letter(mapped[c]) : null));
      // What each square may be: from the word, and from reading it alone.
      const choices = keys.map((_, c) =>
        mapped && hasInk[c] ? letterOptions(mapped[c]) : [],
      );
      const readAlone = keys.map(() => false);
      const readSquare = async (c: number) => {
        readAlone[c] = true;
        const t = letterTokens((await run(strokesOf(keys[c]))).text);
        const one = t.length === 1 ? t[0] : null;
        choices[c] = [...choices[c], ...letterOptions(one)];
        return letter(one);
      };
      // Squares the word didn't settle are read on their own.
      for (let c = 0; c < keys.length; c++) {
        if (hasInk[c] && letters[c] === null) {
          letters[c] = await readSquare(c);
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
      // A full row the word list doesn't have (or one with an unclear
      // look-alike) is most often a misread: each square's other reading is
      // tried, and if exactly one way of taking them is in the list, that
      // is the reading. It is still shown for a yes/no before it counts.
      // The answer never chooses; a row read as the answer is taken as read.
      const asRead = letters.every(l => l !== null) ? letters.join('') : null;
      // A square already read alone that gave nothing can't be settled.
      const hopeless = choices.some(
        (ch, c) => hasInk[c] && readAlone[c] && ch.length === 0,
      );
      if (
        opts.inList &&
        inked === WORD_LENGTH &&
        !hopeless &&
        (asRead === null ||
          (asRead !== w.answer.toUpperCase() && !opts.inList(asRead)))
      ) {
        const before = calls;
        for (let c = 0; c < keys.length; c++) {
          if (!readAlone[c]) {
            await readSquare(c);
          }
        }
        const settled = settleWithList(choices, opts.inList);
        if (settled.word !== null) {
          const was = letters;
          letters = [...settled.word];
          ctx.log.info(TAG, `row ${r + 1}: settled by the word list`, {
            squares: letters.filter((l, c) => l !== was[c]).length,
            calls: calls - before,
          });
        } else {
          ctx.log.info(TAG, `row ${r + 1}: not settled by the word list`, {
            inList: settled.matches,
            calls: calls - before,
          });
        }
      }
      if (inked === WORD_LENGTH && letters.every(l => l !== null)) {
        readings.push({kind: 'word', word: letters.join('')});
      } else {
        readings.push({
          kind: 'incomplete',
          read: letters.map((l, c) => l ?? (hasInk[c] ? '?' : '·')).join(''),
        });
      }
    }
    const already = printed.filter(Boolean).length;
    if (already > 0 || unknownPrinted.length > 0) {
      ctx.log.info(TAG, 'printed rows: not read', {
        known: already,
        unknown: unknownPrinted.length,
      });
    }
    const hardRect = w.layout.hardRect;
    return {
      readings,
      printed,
      unknownPrinted,
      pictures: ourPictures(w, infos),
      waiting,
      hard:
        hardRect !== undefined &&
        infos.some(
          i =>
            isOurPicture(w, i) &&
            i.bounds !== null &&
            sameRect(hardRect, i.bounds),
        ),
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
 * back exactly (M0 P6). So a picture exactly on a tile square, a key or
 * HARD MODE is ours; the owner's own pictures won't sit on those to the
 * pixel.
 */
export function isOurPicture(w: WordlePage, i: ElementInfo): boolean {
  const b = i.bounds;
  return (
    i.type === ELEMENT_TYPE.picture &&
    b !== null &&
    (i.numInPage ?? 0) >= 1 &&
    (i.layer === undefined || i.layer === 0) &&
    (Object.values(w.layout.tileRects).some(r => sameRect(r, b)) ||
      Object.values(w.layout.keyRects).some(r => sameRect(r, b)) ||
      (w.layout.hardRect !== undefined && sameRect(w.layout.hardRect, b)))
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
    keepsOurName: /^w(tile|key|hard)-/.test(path.slice(cut + 1)),
  };
}

/**
 * The marks CHECK manages: letter tiles, keys and the hairline. With
 * `pictures` false (tidying a tap mark), only the hairline: the tiles and
 * keys stay. Pictures on the rows in `keepRows` stay too.
 */
export function wordleTarget(
  w: WordlePage,
  opts: {pictures?: boolean; keepRows?: readonly number[]} = {},
): MarksTarget {
  const pictures = opts.pictures ?? true;
  const kept = (opts.keepRows ?? []).flatMap(r =>
    w.layout.cellRects[r].map(
      (_, c) => w.layout.tileRects[cellKey({row: r, col: c})],
    ),
  );
  return {
    path: w.path,
    page: w.page,
    buttons: w.layout.page.zones.map(z => outset(z.rect, 4)),
    isOurs: (i: ElementInfo) =>
      isOurHairline(w, i) ||
      (pictures &&
        isOurPicture(w, i) &&
        !kept.some(r => i.bounds !== null && sameRect(r, i.bounds))),
  };
}

/**
 * Where a row's ink is: its squares and half the gap on each side. A
 * stroke is in the row whose band holds its centre.
 */
export function rowBand(w: WordlePage, r: number): Rect {
  const rows = w.layout.cellRects;
  const half =
    rows.length > 1 ? Math.floor((rows[1][0].top - rows[0][0].bottom) / 2) : 0;
  const row = rows[r];
  return {
    left: row[0].left - half,
    top: row[0].top - half,
    right: row[row.length - 1].right + half,
    bottom: row[0].bottom + half,
  };
}

/** The ink to take off with the rows printed now: strokes centred in them. */
export function inkInRows(
  w: WordlePage,
  rows: readonly number[],
): {zone: Rect; where: (s: InkStroke) => boolean} {
  const bands = rows.map(r => rowBand(w, r));
  const zone = bands.reduce((a, b) => ({
    left: Math.min(a.left, b.left),
    top: Math.min(a.top, b.top),
    right: Math.max(a.right, b.right),
    bottom: Math.max(a.bottom, b.bottom),
  }));
  return {
    zone,
    where: s => {
      const x = (s.bounds.left + s.bounds.right) / 2;
      const y = (s.bounds.top + s.bounds.bottom) / 2;
      return bands.some(
        b => x >= b.left && x < b.right && y >= b.top && y < b.bottom,
      );
    },
  };
}

/** A checked guess's letter, printed in its square. */
export interface LetterTile {
  key: string;
  letter: string;
  score: LetterScore;
}

/** Every square of every scored row. */
export function letterTilesFor(r: WordleResult): LetterTile[] {
  const out: LetterTile[] = [];
  for (const row of r.rows) {
    if (row.reading.kind !== 'word') {
      continue;
    }
    const word = row.reading.word;
    row.scores?.forEach((score, c) => {
      out.push({
        key: cellKey({row: row.index, col: c}),
        letter: word[c],
        score,
      });
    });
  }
  return out;
}

/** A printed guess's capital height, as a share of its square. */
export const GUESS_FILL = 0.5;

/**
 * A checked guess's letter: a black capital on its square's grey (dark:
 * right place; light: elsewhere; white, which is see-through, when it's
 * not in the word).
 */
export function letterTileImage(
  letter: string,
  score: LetterScore,
  size: Size,
): Uint8Array {
  glyphs ??= new GlyphLibrary(GLYPH_SETS);
  const c = capitalCanvas(glyphs, letter, size, {
    fill: GUESS_FILL,
    ink: 0,
    background:
      score === 'correct'
        ? TILE_GREY.dark
        : score === 'present'
        ? TILE_GREY.light
        : 0xff,
  });
  return encodeGreyAsRgbPng(c.pixels, c.width, c.height, c.changed);
}

const tilePaths = new Map<string, string>();

/**
 * A letter tile's picture, drawn on the device once and kept. Its name is
 * its content only: it mustn't say which letter it is or how it's shaded
 * (shared storage).
 */
async function letterTilePng(
  ctx: ProbeContext,
  t: LetterTile,
  rect: Rect,
): Promise<string> {
  const size = {width: rect.right - rect.left, height: rect.bottom - rect.top};
  const k = `${t.letter}-${t.score}-${size.width}x${size.height}`;
  const hit = tilePaths.get(k);
  if (hit && (await ctx.files.exists(hit))) {
    return hit;
  }
  const png = letterTileImage(t.letter, t.score, size);
  const root = ctx.files.externalRoot;
  const path = `${templateDir(root)}/wtile-${contentId10(png)}.png`;
  if (!(await ctx.files.exists(path))) {
    await ctx.files.mkdir(templateDir(root));
    await ctx.files.writeBase64(path, encodeBase64(png));
  }
  tilePaths.set(k, path);
  return path;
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

let hardPath: string | null = null;

/** HARD MODE on: its picture, drawn on the device once and kept. */
async function hardModePng(ctx: ProbeContext, rect: Rect): Promise<string> {
  if (hardPath && (await ctx.files.exists(hardPath))) {
    return hardPath;
  }
  glyphs ??= new GlyphLibrary(GLYPH_SETS);
  const size = {width: rect.right - rect.left, height: rect.bottom - rect.top};
  const c = renderLayout(hardModeImageLayout(size), glyphs);
  const png = encodeGreyAsRgbPng(c.pixels, c.width, c.height);
  const root = ctx.files.externalRoot;
  const path = `${templateDir(root)}/whard-${contentId10(png)}.png`;
  if (!(await ctx.files.exists(path))) {
    await ctx.files.mkdir(templateDir(root));
    await ctx.files.writeBase64(path, encodeBase64(png));
  }
  hardPath = path;
  return path;
}

/** For tests: forget the key and letter pictures made so far. */
export function clearKeyCache(): void {
  keyPaths.clear();
  tilePaths.clear();
  hardPath = null;
}

/**
 * The new marks: letter tiles, shaded keys (version 2 pages on), HARD MODE
 * on (`hard`, version 3) and the hairline. All or nothing: a mark that
 * can't be made would be lost from the page.
 */
async function createMarks(
  ctx: ProbeContext,
  w: WordlePage,
  tiles: readonly LetterTile[],
  keys: Record<string, KeyState>,
  hard = false,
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
    for (const t of tiles) {
      const rect = w.layout.tileRects[t.key];
      ctx.state.heartbeat(ctx.now());
      if (!(await add(await letterTilePng(ctx, t, rect), rect))) {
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
    const hardRect = w.layout.hardRect;
    if (hard && hardRect) {
      if (!(await add(await hardModePng(ctx, hardRect), hardRect))) {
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
  // The saved game holds the printed guesses' words. Without it nothing is
  // read or printed: a printed row would read as empty, and a state that
  // may only be unreadable for now isn't saved over.
  let state: PuzzleState;
  try {
    state = await ctx.store.load(w.id, w.path);
  } catch (e) {
    ctx.log.warn(TAG, `state: ${e instanceof Error ? e.name : 'error'}`);
    return "Couldn't read the saved game, so nothing was checked. Tap CHECK again.";
  }
  // The NYT's word list (downloaded first if there is none). As on the web
  // game, a guess is taken if it is the answer or in the list; a printed
  // row was taken before. Without a list every guess is taken. Reading
  // uses it too, to settle a misread letter.
  const list = await wordleWordList(ctx, 'if-missing');
  const read = await readRows(ctx, w, state.confirmed, {
    inList: list ? word => list.has(word) : undefined,
    oneNew: true,
  });
  if (typeof read === 'string') {
    return read;
  }
  const failed = Object.values(read.failures).reduce((a, b) => a + b, 0);
  if (read.calls > 0 && failed >= read.calls) {
    ctx.log.warn(TAG, 'every recognition call failed', read.failures);
    return recognitionFailedMessage(read.failures);
  }
  const accepts = (word: string, row: number) =>
    list === null || read.printed[row] || word === w.answer || list.has(word);
  // Before anything is judged: rows read differently from what the owner
  // last confirmed (new or rewritten) are shown for a yes/no. A printed
  // row reads as its confirmed word, so it is never asked about again. A
  // word the list doesn't have isn't asked about: it can't be checked.
  const pending = read.readings.flatMap((r, i) =>
    r.kind === 'word' &&
    state.confirmed[`row${i + 1}`] !== r.word &&
    accepts(r.word, i)
      ? [{row: i + 1, word: r.word}]
      : [],
  );
  if (pending.length > 0) {
    const answer = await askToConfirm(ctx, [
      ...pending.map(p => `Row ${p.row}: ${p.word}`),
      ...(list === null
        ? [
            '',
            "(The word list couldn't be downloaded, so these weren't checked against it.)",
          ]
        : []),
    ]);
    ctx.log.info(TAG, 'asked to confirm', {rows: pending.length, answer});
    if (answer !== 'check') {
      return stoppedMessage(answer);
    }
    for (const p of pending) {
      state.confirmed[`row${p.row}`] = p.word;
    }
  }
  // Hard mode holds for new guesses (it can't be turned on after a print).
  const result = judgeWordle(read.readings, w.answer, ctx.date().getTime(), {
    accepts,
    hard: r => read.hard && !read.printed[r],
  });
  const keys = keyStates(result);
  // Scored rows not printed yet are printed now; their ink goes in the
  // same write (nothing is lost if it fails).
  const printNow = result.rows
    .filter(row => row.scores && !read.printed[row.index])
    .map(row => row.index);
  // Counts only: the guesses, the keys' letters and the answer stay out.
  ctx.log.info(TAG, 'rows scored', {
    rows: result.rows.map(row =>
      row.scores
        ? `${row.scores.filter(s => s === 'correct').length}+${
            row.scores.filter(s => s === 'present').length
          }`
        : row.notInList
        ? 'not in list'
        : row.hardMode
        ? 'hard mode'
        : row.reading.kind,
    ),
    solvedAt: result.solvedAt,
    waiting: read.waiting.length,
    hard: read.hard,
    // The list's size only (0: none could be had).
    wordList: list?.size ?? 0,
    keys: Object.keys(keys).length,
    page: w.layout.version,
    printed: {
      before: read.printed.filter(Boolean).length,
      now: printNow.length,
    },
    // Our pictures already there, and the path the note reports for one.
    pictures: read.pictures,
  });
  state.checks += 1;
  if (result.solvedAt !== null && state.solvedAt === null) {
    state.solvedAt = result.at;
  }
  // Saved before the page changes: a printed row is read from the saved
  // game, so its word must be there before its ink goes.
  let saved = true;
  try {
    await ctx.store.save(state);
  } catch (e) {
    ctx.log.warn(TAG, `state: ${e instanceof Error ? e.name : 'error'}`);
    saved = false;
  }
  // Unknown page version: tiles and keys could land where a later CHECK
  // can't find them, so the page is left alone (review, M3.5).
  let outcome: MarksOutcome | 'unknown page' | 'not saved';
  if (!w.versionKnown) {
    outcome = 'unknown page';
  } else if (!saved) {
    outcome = 'not saved';
  } else {
    const ink = printNow.length > 0 ? inkInRows(w, printNow) : null;
    const target: MarksTarget = {
      ...wordleTarget(w, {keepRows: read.unknownPrinted}),
      ...(ink ? {ink: ink.zone, inkAnyLength: true} : {}),
    };
    outcome = await writeMarks(
      ctx,
      target,
      () => createMarks(ctx, w, letterTilesFor(result), keys, read.hard),
      {verify: true, ...(ink ? {removeInkWhere: ink.where} : {})},
    );
    if (ink && (outcome === 'done' || outcome === 'unverified')) {
      // A write that removes a stroke redraws only that stroke's patch
      // (SDK-NOTES): the page shows the letters once a write that removes
      // none redraws it.
      const again = await writeMarks(
        ctx,
        wordleTarget(w, {pictures: false}),
        () => createGeometry(ctx, w.page, anchorMark(w.layout.anchorZone)),
        {keepDots: true},
      );
      ctx.log.info(TAG, 'page redrawn', {after: 'ink', again});
    }
  }
  ctx.log.info(TAG, 'check done', {
    calls: read.calls,
    failures: read.failures,
    ms: read.ms,
    strokes: read.strokes,
    marked: outcome,
  });
  // The word, once the sixth guess missed it (owner, build 1115).
  const lines = [wordleSummary(result, w.answer, read.waiting)];
  for (const r of read.unknownPrinted) {
    lines.push(
      `Row ${
        r + 1
      }'s printed guess isn't in the saved game, so it was left as it is and not counted.`,
    );
  }
  if (outcome === 'unverified') {
    lines.push('(Some letters may not have landed; tap CHECK again.)');
  } else if (outcome === 'unknown page') {
    lines.push(
      "(Couldn't tell which page layout this is, so nothing was printed; tap CHECK again.)",
    );
  } else if (outcome === 'not saved') {
    lines.push(
      "(Couldn't save the game, so the guesses weren't printed; tap CHECK again.)",
    );
  } else if (outcome !== 'done') {
    lines.push("(Couldn't print the guesses on the page; tap CHECK again.)");
  }
  return lines.join('\n');
}

/** What the button where REVEAL was says on a page from before HARD MODE. */
export const NO_WORDLE_REVEAL =
  "Wordle has no REVEAL now: if your sixth guess isn't the word, CHECK's message shows it. (New Wordle pages have HARD MODE here.)";

export const HARD_MODE_ON =
  'Hard mode on: a letter shown in the right place must stay there, and a letter shown in the word must be used again, in every guess after.';

export const HARD_MODE_TOO_LATE =
  'Hard mode can only be turned on before your first guess is checked.';

/**
 * The button where REVEAL was (owner, build 1115). On a version 3 page it
 * is HARD MODE: on only while no guess is printed, off at any time, shown
 * on by our picture over it. On older pages it says Wordle has no REVEAL
 * now. Either way a pen tap's dot on it goes. Returns the text for the
 * dialog ('' when hard mode went off: the page shows it).
 */
export async function wordleHardMode(ctx: ProbeContext): Promise<string> {
  const w = await currentWordlePage(ctx);
  if (typeof w === 'string') {
    return w;
  }
  const tidy = () =>
    writeMarks(
      ctx,
      wordleTarget(w, {pictures: false}),
      () => createGeometry(ctx, w.page, anchorMark(w.layout.anchorZone)),
      {onlyIfTapMarks: true},
    );
  const hardRect = w.layout.hardRect;
  if (!w.versionKnown) {
    return "Couldn't tell which page layout this is; the page was left alone.";
  }
  if (!hardRect) {
    ctx.log.info(TAG, 'reveal tapped: Wordle has none now');
    await tidy();
    return NO_WORDLE_REVEAL;
  }
  const found = await scanMarks(ctx, wordleTarget(w), {dots: false});
  if (!found) {
    return "Couldn't read the page, so HARD MODE wasn't changed. Tap it again.";
  }
  const on = found.ours.some(
    i =>
      i.type === ELEMENT_TYPE.picture &&
      i.bounds !== null &&
      sameRect(hardRect, i.bounds),
  );
  const guessed = found.ours.some(
    i =>
      i.type === ELEMENT_TYPE.picture &&
      i.bounds !== null &&
      Object.values(w.layout.tileRects).some(r => sameRect(r, i.bounds!)),
  );
  if (!on && guessed) {
    ctx.log.info(TAG, 'hard mode: too late to turn on');
    await tidy();
    return HARD_MODE_TOO_LATE;
  }
  // Only the hairline and HARD MODE's picture: tiles and keys stay.
  const base = wordleTarget(w, {pictures: false});
  const target: MarksTarget = {
    ...base,
    isOurs: i =>
      base.isOurs(i) ||
      (isOurPicture(w, i) && i.bounds !== null && sameRect(hardRect, i.bounds)),
  };
  const outcome = await writeMarks(
    ctx,
    target,
    () => createMarks(ctx, w, [], {}, !on),
    {verify: true},
  );
  ctx.log.info(TAG, 'hard mode', {now: on ? 'off' : 'on', outcome});
  if (outcome !== 'done' && outcome !== 'unverified') {
    return "Couldn't change HARD MODE on the page. Tap it again.";
  }
  return on ? '' : HARD_MODE_ON;
}
