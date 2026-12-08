/**
 * Minute Cryptic on the device (M-C.1): today's page, HINT and CHECK.
 *
 * - Today's Minute Cryptic: the site's puzzle for today (kept privately; it
 *   holds the answer and hints), a page drawn on the device, a note
 *   "Minute Cryptic - YYYY-MM-DD".
 * - Each hint has its own button, named by its type (page version 4,
 *   owner's request: choose the hint, as on the website). A tap shows that
 *   hint in the dialog, its clue parts in bold (owner's choice, M-C.0); the
 *   first time, it counts toward par.
 * - On older pages, HINT shows the next hint. Once one is seen, HINT shows
 *   it again and asks before giving the next.
 * - REVEAL (M-C.2) asks, then prints the next letter, in the puzzle's own
 *   order, in its box in grey (a picture, as the website fills it in).
 *   Letters count toward par with hints; CHECK takes them as written.
 * - CHECK reads the boxes as one word (square by square where that doesn't
 *   fit), asks "Is this what you wrote?", then draws a tick or a cross.
 * - Logs never contain the clue, a hint, the answer or what was read: only
 *   counts and timings. Hints used are kept in the state as "hint1"…,
 *   letters revealed as "letter1"… (by box, from 1).
 */
import {GLYPH_SETS} from '../assets/glyphs.generated';
import {anchorMark, crossMarks, tickMarks} from '../games/mini';
import {assignStrokes, type StrokeBox} from '../ink/assign';
import {detectFrameFromMany, toPagePx} from '../ink/frame';
import {containsRect, outset, type Rect, type Size} from '../layout/geometry';
import {MC_LAYOUT_VERSION, mcLayout, type McLayout} from '../layout/mc';
import {MANTA_PAGE} from '../layout/page';
import {endFits, hintPrompt} from '../mc/hint';
import {enumeration, type McPuzzle} from '../mc/puzzle';
import {fetchAndKeepToday, loadMc, loadOrRecoverMc} from '../mc/repository';
import {cellKey} from '../model/grid';
import {longDate} from '../nyt/mini';
import type {ProbeContext} from '../probes/context';
import {describeAll, type ElementInfo} from '../probes/elements';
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
import {GreyCanvas, renderLayout, strokeSegment} from '../render/raster';
import {gameNoteOf, gameNotePath, localDate, templateDir} from '../sdk/paths';
import {describe} from '../sdk/result';
import {ELEMENT_TYPE, type ElementLike} from '../sdk/types';
import {emptyState, type PuzzleState} from '../state/store';
import {askToConfirm, stoppedMessage} from './confirm';
import {
  createGeometry,
  DOT_PX,
  MARK_COLOURS,
  recognitionFailedMessage,
  resetState,
  scanMarks,
  writeMarks,
  type MarksTarget,
} from './mini';
import {
  createGameNote,
  existingGameNote,
  openItYourself,
  type GameNoteKey,
} from './notes';

const TAG = 'mc';

/** Where today's note goes (Document/Games/<date>/Minute Cryptic.note). */
export function mcNotePath(date: string, root: string): string {
  return gameNotePath('Minute Cryptic', date, root);
}

/** A Minute Cryptic note's date, from its path (its day's folder, or the old name). */
export function mcDateFromPath(path: string | null | undefined): string | null {
  const n = gameNoteOf(path);
  return n?.game === 'Minute Cryptic' ? n.key : null;
}

export function isMcNotePath(path: string | null | undefined): boolean {
  return mcDateFromPath(path) !== null;
}

/** A page template's date and layout version ("mc1-<date>-<id>"). */
export function mcTemplateInfo(
  name: unknown,
): {date: string; version: number} | null {
  if (typeof name !== 'string') {
    return null;
  }
  const m = /mc(\d+)-(\d{4}-\d{2}-\d{2})-[0-9a-f]{10}$/.exec(name);
  return m ? {date: m[2], version: Number(m[1])} : null;
}

export function mcTitle(date: string): string {
  return `Minute Cryptic · ${longDate(date)}`;
}

const pageLayout = (
  p: McPuzzle,
  size: Size = MANTA_PAGE,
  version: number = MC_LAYOUT_VERSION,
): McLayout => mcLayout(p, mcTitle(p.date), size, version);

let glyphs: GlyphLibrary | null = null;

/** Draws today's page and saves it as a template. */
async function drawMcTemplate(ctx: ProbeContext, p: McPuzzle): Promise<string> {
  const t0 = ctx.now();
  glyphs ??= new GlyphLibrary(GLYPH_SETS);
  const canvas = renderLayout(pageLayout(p).page, glyphs);
  const t1 = ctx.now();
  ctx.state.heartbeat(t1);
  const png = encodeGreyAsRgbPng(
    canvas.pixels,
    canvas.width,
    canvas.height,
    canvas.changed,
  );
  const root = ctx.files.externalRoot;
  const path = `${templateDir(root)}/mc${MC_LAYOUT_VERSION}-${
    p.date
  }-${contentId10(png)}.png`;
  await ctx.files.mkdir(templateDir(root));
  if (!(await ctx.files.exists(path))) {
    await ctx.files.writeBase64(path, encodeBase64(png));
  }
  ctx.log.info(TAG, 'page drawn', {
    drawMs: t1 - t0,
    encodeMs: ctx.now() - t1,
    pngKB: Math.round(png.length / 1024),
    letters: p.answer.length,
    words: p.words.length,
    hints: p.hints.length,
  });
  return path;
}

/** Puzzles → Play → Today's Minute Cryptic. Returns the text for the dialog. */
export async function startTodaysMinuteCryptic(
  ctx: ProbeContext,
): Promise<string> {
  const date = localDate(ctx.date());
  const kept = (await loadMc(ctx, date)) ?? (await fetchAndKeepToday(ctx));
  if (typeof kept === 'string') {
    return kept;
  }
  const root = ctx.files.externalRoot;
  const key: GameNoteKey = {game: 'Minute Cryptic', date, oldKey: date};
  let notePath = await existingGameNote(ctx, key);
  if (notePath !== null) {
    ctx.log.info(TAG, 'note exists, reopening');
  } else {
    const template = await drawMcTemplate(ctx, kept);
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
    ? `${mcTitle(date)}: write the answer in the boxes, then tap CHECK.`
    : openItYourself(notePath, root);
}

export interface McPage {
  path: string;
  page: number;
  size: Size;
  puzzle: McPuzzle;
  layout: McLayout;
}

/** The open Minute Cryptic page, or a message saying why there isn't one. */
export async function currentMcPage(
  ctx: ProbeContext,
): Promise<McPage | string> {
  const pathRes = await ctx.sdk.getCurrentFilePath();
  const pageRes = await ctx.sdk.getCurrentPageNum();
  if (!pathRes.ok || !pageRes.ok) {
    return "Couldn't tell which note is open.";
  }
  const tpl = await ctx.sdk.getNotePageTemplate(pathRes.value, pageRes.value);
  const name = tpl.ok ? (tpl.value as {name?: unknown} | null)?.name : null;
  // A page added to the note has another template: it isn't the game. The
  // note's name is used only when the template can't be read.
  const info = typeof name === 'string' ? mcTemplateInfo(name) : null;
  const date =
    typeof name === 'string'
      ? info?.date ?? null
      : mcDateFromPath(pathRes.value);
  if (!date) {
    return 'This page is not a Minute Cryptic.';
  }
  // Where the boxes are depends on the page's version (3 moved them).
  if (!info) {
    ctx.log.warn(TAG, 'page version unknown; taking the newest');
  }
  const version = info?.version ?? MC_LAYOUT_VERSION;
  const puzzle = await loadOrRecoverMc(ctx, date);
  if (typeof puzzle === 'string') {
    return puzzle;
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
    puzzle,
    layout: pageLayout(puzzle, size, version),
  };
}

async function loadState(
  ctx: ProbeContext,
  w: McPage,
): Promise<{state: PuzzleState; loaded: boolean}> {
  try {
    return {state: await ctx.store.load(w.puzzle.id, w.path), loaded: true};
  } catch (e) {
    ctx.log.warn(TAG, `state: ${e instanceof Error ? e.name : 'error'}`);
    return {state: emptyState(w.puzzle.id, w.path), loaded: false};
  }
}

/** Saves the state; false (and a warning) if that failed. */
async function saveState(
  ctx: ProbeContext,
  state: PuzzleState,
): Promise<boolean> {
  try {
    await ctx.store.save(state);
    return true;
  } catch (e) {
    ctx.log.warn(TAG, `state: ${e instanceof Error ? e.name : 'error'}`);
    return false;
  }
}

/** How many hints the owner has seen. */
export function hintsUsed(state: PuzzleState): number {
  return state.revealed.filter(k => /^hint\d+$/.test(k)).length;
}

/** The boxes REVEAL has filled (0-based), from the state's "letterN". */
export function revealedBoxes(state: PuzzleState, letters: number): number[] {
  const out = new Set<number>();
  for (const k of state.revealed) {
    const m = /^letter(\d+)$/.exec(k);
    const i = m ? Number(m[1]) - 1 : -1;
    if (i >= 0 && i < letters) {
      out.add(i);
    }
  }
  return [...out].sort((a, b) => a - b);
}

/** Hints used and letters revealed (once any are), against par. */
const parLine = (p: McPuzzle, hints: number, letters = 0) =>
  `Hints used: ${hints} of ${p.hints.length}${
    letters > 0 ? ` · letters revealed: ${letters}` : ''
  }${p.par !== null ? ` · par ${p.par}` : ''}`;

const lettersOf = (p: McPuzzle, state: PuzzleState) =>
  revealedBoxes(state, p.answer.length).length;

/**
 * A tap on a hint button (`zone`: "HINT-1" … on a version 4 page) or on
 * HINT. Returns the text for the dialog ('' for none: the owner closed the
 * question, or no button is printed where the tap was).
 */
export async function hintMc(
  ctx: ProbeContext,
  zone: string = 'HINT',
): Promise<string> {
  const w = await currentMcPage(ctx);
  if (typeof w === 'string') {
    return w;
  }
  const buttons = w.layout.hintButtons;
  const chosen = buttons.find(b => b.zone === zone);
  // HINT's spot holds the middle hint button's: on an older page a tap
  // there is HINT. Elsewhere, no button is printed on this page.
  const nextHint =
    buttons.length === 0 && (zone === 'HINT' || zone === 'HINT-2');
  if (!chosen && !nextHint) {
    ctx.log.info(TAG, 'hint: no button there on this page', {zone});
    return '';
  }
  // The dialogs change nothing on the page: redraw it first (see redrawPage).
  await redrawPage(ctx, w);
  return chosen ? chosenHint(ctx, w, chosen.hint) : nextHintMc(ctx, w);
}

/** A hint chosen by its button: shown, and counted the first time. */
async function chosenHint(
  ctx: ProbeContext,
  w: McPage,
  n: number,
): Promise<string> {
  const p = w.puzzle;
  const {state, loaded} = await loadState(ctx, w);
  const again = state.revealed.includes(`hint${n}`);
  if (!again && loaded) {
    state.revealed = [...state.revealed, `hint${n}`];
    await saveState(ctx, state);
  }
  const used = Math.min(
    p.hints.length,
    hintsUsed(state) + (again || loaded ? 0 : 1),
  );
  // Counts only: which hint, and how its ranges' ends fit word ends.
  ctx.log.info(TAG, again ? 'hint shown again' : 'hint shown', {
    hint: n,
    of: p.hints.length,
    used,
    ranges: p.hints[n - 1].ranges.length,
    endsAtWordEnd: endFits(p.clue, p.hints[n - 1].ranges),
  });
  return `${hintPrompt(p, n, {chosen: true})}\n\n${parLine(
    p,
    used,
    lettersOf(p, state),
  )}`;
}

/**
 * HINT (pages before version 4). The first tap shows hint 1. After that the
 * latest hint is shown again with a question: the next one only on "Next
 * hint".
 */
async function nextHintMc(ctx: ProbeContext, w: McPage): Promise<string> {
  const p = w.puzzle;
  if (p.hints.length === 0) {
    return "Today's puzzle came with no hints.";
  }
  const {state, loaded} = await loadState(ctx, w);
  const used = Math.min(hintsUsed(state), p.hints.length);
  let show = used + 1;
  if (used > 0) {
    if (used >= p.hints.length) {
      ctx.log.info(TAG, 'hint shown again', {hint: used, of: p.hints.length});
      return `${hintPrompt(p, used)}\n\nThat was the last hint. ${parLine(
        p,
        used,
        lettersOf(p, state),
      )}`;
    }
    const r = await ctx.sdk.confirm(
      `${hintPrompt(p, used)}\n\n${parLine(
        p,
        used,
        lettersOf(p, state),
      )}. Show hint ${used + 1}? It counts toward par.`,
      'Next hint',
      'Close',
    );
    if (!r.ok || r.value !== true) {
      ctx.log.info(TAG, 'hint shown again', {hint: used, of: p.hints.length});
      return '';
    }
    show = used + 1;
  }
  if (loaded) {
    state.revealed = [...new Set([...state.revealed, `hint${show}`])];
    await saveState(ctx, state);
  }
  // Counts only: which hint, and how its ranges' ends fit word ends.
  ctx.log.info(TAG, 'hint shown', {
    hint: show,
    of: p.hints.length,
    ranges: p.hints[show - 1].ranges.length,
    endsAtWordEnd: endFits(p.clue, p.hints[show - 1].ranges),
  });
  return `${hintPrompt(p, show)}\n\n${parLine(p, show, lettersOf(p, state))}`;
}

export interface AnswerRead {
  /** One per box: the letter read, or null. */
  letters: (string | null)[];
  hasInk: boolean[];
  /** Boxes with a picture exactly on them: a letter REVEAL printed. */
  printed: boolean[];
  wholeWord: boolean;
  strokes: number;
  calls: number;
  failures: Record<string, number>;
  ms: number;
}

/** Reads the boxes: as one word first, box by box where that doesn't fit. */
export async function readAnswer(
  ctx: ProbeContext,
  w: McPage,
): Promise<AnswerRead | string> {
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
    const keys = w.layout.boxes.map((_, c) => cellKey({row: 0, col: c}));
    const strokesOf = (key: string) =>
      (assignment.byCell.get(key) ?? []).map(i => elements[i]);
    const letter = (t: string | null | undefined) => {
      const ch = t ? displayChar(t) : '';
      return isLetter(ch) ? ch.toUpperCase() : null;
    };
    const hasInk = keys.map(k => assignment.byCell.has(k));
    const printed = w.layout.boxes.map(b => infos.some(i => isOnBox(i, b)));
    let letters: (string | null)[] = keys.map(() => null);
    let wholeWord = false;
    if (hasInk.some(Boolean)) {
      const whole = await run(keys.flatMap(strokesOf));
      const mapped = whole.partial
        ? null
        : mapEntryToCells(letterTokens(whole.text), hasInk, whole.text);
      wholeWord = mapped !== null;
      letters = keys.map((_, c) => (mapped ? letter(mapped[c]) : null));
      for (let c = 0; c < keys.length; c++) {
        if (hasInk[c] && letters[c] === null) {
          const single = await run(strokesOf(keys[c]));
          const t = letterTokens(single.text);
          letters[c] = t.length === 1 ? letter(t[0]) : null;
        }
      }
      letters = letters.map((l, c) => (hasInk[c] ? l : null));
    }
    return {
      letters,
      hasInk,
      printed,
      wholeWord,
      strokes: strokeIdx.length,
      calls,
      failures,
      ms: ctx.now() - t0,
    };
  } finally {
    ctx.sdk.recycle(elements);
  }
}

/** The letters as the owner wrote them, words apart: "CLOSE UP", "AB?D". */
export function asWritten(
  letters: readonly (string | null)[],
  hasInk: readonly boolean[],
  words: readonly number[],
): string {
  const out: string[] = [];
  let i = 0;
  for (const n of words) {
    out.push(
      letters
        .slice(i, i + n)
        .map((l, k) => l ?? (hasInk[i + k] ? '?' : '·'))
        .join(''),
    );
    i += n;
  }
  return out.join(' ');
}

/** Same rect within 2 px on every side (the note reads a picture's rect back exactly). */
const sameRect = (a: Rect, b: Rect) =>
  Math.abs(a.left - b.left) <= 2 &&
  Math.abs(a.top - b.top) <= 2 &&
  Math.abs(a.right - b.right) <= 2 &&
  Math.abs(a.bottom - b.bottom) <= 2;

/**
 * Our marks: the tick or cross at the verdict spot, and the hairline. The
 * mark is a picture exactly on the verdict spot (since 1087; found by where
 * it sits, as Wordle's tiles: the note keeps its own copy of the file), or
 * straight lines in our pen and colours inside it (pages checked before).
 */
export function mcTarget(w: McPage): MarksTarget {
  const verdict = outset(w.layout.verdict, 8);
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
        sameRect(i.bounds, w.layout.verdict)) ||
        (i.type === ELEMENT_TYPE.geometry &&
          i.geometryType === 'straightLine' &&
          i.penType === 10 &&
          MARK_COLOURS.has(i.penColor ?? -1) &&
          (containsRect(verdict, i.bounds) ||
            (i.penColor === 0xfe && containsRect(anchor, i.bounds))))),
  };
}

/** Only our hairline: for a write that takes the tap dots off alone. */
function hairlineTarget(w: McPage): MarksTarget {
  const t = mcTarget(w);
  const anchor = outset(w.layout.anchorZone, 4);
  return {
    ...t,
    isOurs: i =>
      t.isOurs(i) &&
      i.type === ELEMENT_TYPE.geometry &&
      i.penColor === 0xfe &&
      i.bounds !== null &&
      containsRect(anchor, i.bounds),
  };
}

const hairline = (ctx: ProbeContext, w: McPage) =>
  createGeometry(ctx, w.page, anchorMark(w.layout.anchorZone));

/** The tick or cross as lines (pages before 1087; now only if a picture fails). */
function verdictMarks(w: McPage, right: boolean) {
  const r: Rect = w.layout.verdict;
  return [
    ...(right ? tickMarks(r) : crossMarks(r)),
    ...anchorMark(w.layout.anchorZone),
  ];
}

/** The mark's pen in the picture, in page pixels. */
export const VERDICT_PEN = 10;

/**
 * The tick or cross as a picture: the Mini's lines, drawn with a round pen.
 * Its white is see-through on the page.
 */
export function verdictImage(right: boolean, size: Size): Uint8Array {
  const c = new GreyCanvas(size.width, size.height);
  const box: Rect = {left: 0, top: 0, right: size.width, bottom: size.height};
  for (const l of right ? tickMarks(box) : crossMarks(box)) {
    strokeSegment(c, l.points[0], l.points[1], VERDICT_PEN);
  }
  return encodeGreyAsRgbPng(c.pixels, c.width, c.height);
}

const verdictPaths = new Map<string, string>();

/**
 * The mark's picture, drawn on the device once and kept. Its name is its
 * content only: the file sits in shared storage (as Wordle's keys).
 */
async function verdictPng(
  ctx: ProbeContext,
  right: boolean,
  size: Size,
): Promise<string> {
  const k = `${right ? 'tick' : 'cross'}-${size.width}x${size.height}`;
  const hit = verdictPaths.get(k);
  if (hit && (await ctx.files.exists(hit))) {
    return hit;
  }
  const png = verdictImage(right, size);
  const root = ctx.files.externalRoot;
  const path = `${templateDir(root)}/mcmark-${contentId10(png)}.png`;
  if (!(await ctx.files.exists(path))) {
    await ctx.files.mkdir(templateDir(root));
    await ctx.files.writeBase64(path, encodeBase64(png));
  }
  verdictPaths.set(k, path);
  return path;
}

/** For tests: forget the mark and letter pictures made so far. */
export function clearVerdictCache(): void {
  verdictPaths.clear();
  letterPaths.clear();
}

/** A revealed letter's grey (the owner's ink is black). */
export const LETTER_GREY = 0x60;
/** A capital's height, as a share of its box. */
export const LETTER_FILL = 0.55;
/** The capitals REVEAL prints come from this set (scripts/glyphs.ts). */
export const LETTER_GLYPHS = {weight: 600, size: 128} as const;

/**
 * A revealed letter drawn the size of its box: the capital in grey, scaled
 * from the large glyph set (each pixel averages 4×4 samples), its capital
 * height centred.
 */
export function letterCanvas(letter: string, size: Size): GreyCanvas {
  glyphs ??= new GlyphLibrary(GLYPH_SETS);
  const set = glyphs.get(LETTER_GLYPHS.weight, LETTER_GLYPHS.size);
  const g = set.glyph(letter);
  const c = new GreyCanvas(size.width, size.height);
  const cap = set.glyph('H')?.h ?? g?.h ?? 0;
  if (g && g.w > 0 && g.h > 0 && cap > 0) {
    const k = (LETTER_FILL * size.height) / cap;
    const baseline = (size.height + cap * k) / 2;
    const x0 = (size.width - g.w * k) / 2;
    const y0 = baseline + g.dy * k;
    const top = Math.max(0, Math.floor(y0));
    const bottom = Math.min(size.height, Math.ceil(y0 + g.h * k));
    const left = Math.max(0, Math.floor(x0));
    const right = Math.min(size.width, Math.ceil(x0 + g.w * k));
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        let sum = 0;
        for (let sy = 0; sy < 4; sy++) {
          const gy = Math.floor((y + (sy + 0.5) / 4 - y0) / k);
          if (gy < 0 || gy >= g.h) {
            continue;
          }
          for (let sx = 0; sx < 4; sx++) {
            const gx = Math.floor((x + (sx + 0.5) / 4 - x0) / k);
            if (gx >= 0 && gx < g.w) {
              sum += g.coverage[gy * g.w + gx];
            }
          }
        }
        const a = sum / (16 * 15);
        if (a > 0) {
          c.pixels[y * size.width + x] = Math.round(
            255 * (1 - a) + LETTER_GREY * a,
          );
        }
      }
    }
  }
  return c;
}

/** The letter as a PNG: its white is see-through on the page. */
export function letterImage(letter: string, size: Size): Uint8Array {
  const c = letterCanvas(letter, size);
  return encodeGreyAsRgbPng(c.pixels, c.width, c.height);
}

const letterPaths = new Map<string, string>();

/**
 * A revealed letter's picture, drawn on the device once and kept. Its name
 * is its content only: it mustn't say which letter it is (shared storage).
 */
async function letterPng(
  ctx: ProbeContext,
  letter: string,
  size: Size,
): Promise<string> {
  const k = `${letter}-${size.width}x${size.height}`;
  const hit = letterPaths.get(k);
  if (hit && (await ctx.files.exists(hit))) {
    return hit;
  }
  const png = letterImage(letter, size);
  const root = ctx.files.externalRoot;
  const path = `${templateDir(root)}/mcletter-${contentId10(png)}.png`;
  if (!(await ctx.files.exists(path))) {
    await ctx.files.mkdir(templateDir(root));
    await ctx.files.writeBase64(path, encodeBase64(png));
  }
  letterPaths.set(k, path);
  return path;
}

/** A picture exactly on box `b`: a letter REVEAL printed (found by where it sits). */
function isOnBox(i: ElementInfo, b: Rect): boolean {
  return (
    i.type === ELEMENT_TYPE.picture &&
    i.bounds !== null &&
    (i.numInPage ?? 0) >= 1 &&
    (i.layer === undefined || i.layer === 0) &&
    sameRect(b, i.bounds)
  );
}

/** REVEAL's letters (pictures exactly on a box) and the hairline. */
function lettersTarget(w: McPage): MarksTarget {
  const hair = hairlineTarget(w);
  return {
    ...hair,
    isOurs: (i: ElementInfo) =>
      hair.isOurs(i) || w.layout.boxes.some(b => isOnBox(i, b)),
  };
}

/** The revealed letters' pictures, in their boxes, and the hairline. */
async function letterElements(
  ctx: ProbeContext,
  w: McPage,
  boxes: readonly number[],
): Promise<ElementLike[]> {
  const created: ElementLike[] = [];
  try {
    for (const i of boxes) {
      const r = w.layout.boxes[i];
      const path = await letterPng(ctx, w.puzzle.answer[i], {
        width: r.right - r.left,
        height: r.bottom - r.top,
      });
      const el = await ctx.sdk.createPictureElement(path, r, w.page);
      if (!el.ok) {
        // The code only: a message could name the file.
        ctx.log.warn(TAG, `createPictureElement failed (${el.code ?? '-'})`);
        ctx.sdk.recycle(created);
        return [];
      }
      created.push(el.value);
    }
  } catch (e) {
    ctx.log.warn(
      TAG,
      `letter picture: ${e instanceof Error ? e.name : 'error'}`,
    );
    ctx.sdk.recycle(created);
    return [];
  }
  const line = await hairline(ctx, w);
  if (line.length === 0) {
    ctx.sdk.recycle(created);
    return [];
  }
  return [...created, ...line];
}

/**
 * The new marks: the tick or cross as a picture, and the hairline. The pen's
 * eraser erased part of a mark drawn as lines (build 1086); a placed picture
 * it shouldn't touch (to be seen on the device). If the picture can't be
 * made, lines as before: a mark the eraser can reach beats none.
 */
async function verdictElements(
  ctx: ProbeContext,
  w: McPage,
  right: boolean,
): Promise<ElementLike[]> {
  const r = w.layout.verdict;
  let picture: ElementLike | null = null;
  try {
    const path = await verdictPng(ctx, right, {
      width: r.right - r.left,
      height: r.bottom - r.top,
    });
    const el = await ctx.sdk.createPictureElement(path, r, w.page);
    if (el.ok) {
      picture = el.value;
    } else {
      // The code only: a message could name the file.
      ctx.log.warn(TAG, `createPictureElement failed (${el.code ?? '-'})`);
    }
  } catch (e) {
    ctx.log.warn(TAG, `mark picture: ${e instanceof Error ? e.name : 'error'}`);
  }
  if (!picture) {
    ctx.log.warn(TAG, 'mark drawn as lines');
    return createGeometry(ctx, w.page, verdictMarks(w, right));
  }
  const line = await hairline(ctx, w);
  if (line.length === 0) {
    ctx.sdk.recycle([picture]);
    return [];
  }
  return [picture, ...line];
}

/**
 * Takes a pen tap's dot off the page in a write of its own (with our
 * hairline: a batch can't be empty). A write that removes a stroke redraws
 * only that stroke's patch on screen (SDK-NOTES; build 1085: the old tick
 * stayed after a cross replaced it), so the write after this one, which
 * removes no stroke, is the one that redraws the page.
 */
async function tidyTapDots(ctx: ProbeContext, w: McPage): Promise<void> {
  const tidied = await writeMarks(
    ctx,
    hairlineTarget(w),
    () => hairline(ctx, w),
    {
      onlyIfTapMarks: true,
    },
  );
  if (tidied !== 'no tap marks') {
    ctx.log.info(TAG, `tap dots first: ${tidied}`);
  }
}

/**
 * Redraws the page as it is, before a dialog that changes nothing on it.
 * After a CHECK that wrote nothing, the screen showed the page without the
 * owner's letters until the next write redrew it (build 1086; the letters
 * were in the note all along). Two writes: the tap dots and our hairline
 * out and the hairline back; then the hairline again, a write that removes
 * no stroke, which is the kind that redraws the page.
 */
async function redrawPage(ctx: ProbeContext, w: McPage): Promise<void> {
  const first = await writeMarks(ctx, hairlineTarget(w), () =>
    hairline(ctx, w),
  );
  const second =
    first === 'done'
      ? await writeMarks(ctx, hairlineTarget(w), () => hairline(ctx, w), {
          keepDots: true,
        })
      : 'skipped';
  ctx.log.info(TAG, 'page redrawn', {first, second});
}

/** CHECK on a Minute Cryptic page. Returns the text for the dialog. */
export async function checkMc(ctx: ProbeContext): Promise<string> {
  const w = await currentMcPage(ctx);
  if (typeof w === 'string') {
    return w;
  }
  const p = w.puzzle;
  const read = await readAnswer(ctx, w);
  if (typeof read === 'string') {
    return read;
  }
  const failed = Object.values(read.failures).reduce((a, b) => a + b, 0);
  if (read.calls > 0 && failed >= read.calls) {
    ctx.log.warn(TAG, 'every recognition call failed', read.failures);
    await redrawPage(ctx, w);
    return recognitionFailedMessage(read.failures);
  }
  // A revealed letter is printed in its box: it counts as written (ink
  // there, e.g. traced over it, is left out). Revealed: as the state says,
  // or as the page shows (a save that failed, a state that can't be read).
  const {state, loaded} = await loadState(ctx, w);
  const saved = revealedBoxes(state, p.answer.length);
  const shown = read.letters
    .map((_, i) => i)
    .filter(i => saved.includes(i) || read.printed[i]);
  const letters = read.letters.map((l, i) =>
    shown.includes(i) ? p.answer[i] : l,
  );
  const filled = read.hasInk.map((h, i) => h || shown.includes(i));
  const inked = read.hasInk.filter(Boolean).length;
  const known = letters.filter(Boolean).length;
  ctx.log.info(TAG, 'answer read', {
    boxes: read.letters.length,
    inked,
    revealed: shown.length,
    letters: known,
    asWord: read.wholeWord,
    strokes: read.strokes,
    calls: read.calls,
    failures: read.failures,
    ms: read.ms,
  });
  if (inked === 0 && shown.length === 0) {
    await redrawPage(ctx, w);
    return 'Write your answer in the boxes, one letter per box, then tap CHECK.';
  }
  const written = asWritten(letters, filled, p.words);
  if (known < letters.length) {
    await redrawPage(ctx, w);
    return `Read so far: ${written}\n(? couldn't be read, · is empty.) Fill every box, rewrite any unclear letter, then tap CHECK again.`;
  }
  if (state.confirmed.answer !== written) {
    const answer = await askToConfirm(ctx, [
      `${written} ${enumeration(p.words)}`,
    ]);
    ctx.log.info(TAG, 'asked to confirm', {answer});
    if (answer !== 'check') {
      await redrawPage(ctx, w);
      return stoppedMessage(answer);
    }
    state.confirmed.answer = written;
  }
  const right = letters.join('') === p.answer;
  await tidyTapDots(ctx, w);
  const outcome = await writeMarks(
    ctx,
    mcTarget(w),
    () => verdictElements(ctx, w, right),
    {verify: true, keepDots: true},
  );
  const hints = Math.min(hintsUsed(state), p.hints.length);
  if (loaded) {
    state.checks += 1;
    if (right && state.solvedAt === null) {
      state.solvedAt = ctx.date().getTime();
    }
    await saveState(ctx, state);
  }
  ctx.log.info(TAG, 'check done', {
    right,
    checks: state.checks,
    hints,
    revealed: shown.length,
    marked: outcome,
  });
  const summary = right
    ? `Solved! ${parLine(p, hints, shown.length)}.`
    : `Not right yet. ${parLine(p, hints, shown.length)}. ${whereHintsAre(
        w,
        state,
      )}`;
  return outcome === 'done' || outcome === 'unverified'
    ? summary
    : `${summary}\n(Couldn't update the mark on the page.)`;
}

/** "A, B or C". */
const orList = (xs: readonly string[]) =>
  xs.length <= 1
    ? xs.join('')
    : `${xs.slice(0, -1).join(', ')} or ${xs[xs.length - 1]}`;

/** After a wrong answer: where to get a hint. */
function whereHintsAre(w: McPage, state: PuzzleState): string {
  const buttons = w.layout.hintButtons;
  if (buttons.length === 0) {
    return `HINT gives ${
      hintsUsed(state) < w.puzzle.hints.length
        ? 'the next hint'
        : 'the hints again'
    }.`;
  }
  const unseen = buttons
    .filter(b => !state.revealed.includes(`hint${b.hint}`))
    .map(b => b.label);
  return unseen.length > 0
    ? `Tap ${orList(unseen)} for a hint.`
    : 'The hint buttons show the hints again.';
}

/**
 * REVEAL (M-C.2): asks, then prints the next letter in the puzzle's reveal
 * order in its box, as the website fills it in. Returns the text for a
 * dialog: '' when it worked (the page shows it) or the owner closed the
 * question.
 */
export async function revealMc(ctx: ProbeContext): Promise<string> {
  const w = await currentMcPage(ctx);
  if (typeof w === 'string') {
    return w;
  }
  const p = w.puzzle;
  const {state, loaded} = await loadState(ctx, w);
  const saved = revealedBoxes(state, p.answer.length);
  const hints = Math.min(hintsUsed(state), p.hints.length);
  // The dialogs change nothing on the page: redraw it first (see redrawPage).
  await redrawPage(ctx, w);
  // A letter printed on the page counts as revealed even if the saved state
  // is gone (an update empties the plugin's folder; build 1099 printed the
  // first letter again and took another one off the page).
  const onPage = await scanMarks(ctx, lettersTarget(w), {dots: false});
  if (!onPage) {
    return "Couldn't read the page, so nothing was revealed. Try again.";
  }
  const printed = w.layout.boxes
    .map((b, i) => (onPage.ours.some(o => isOnBox(o, b)) ? i : -1))
    .filter(i => i >= 0);
  const shown = [...new Set([...saved, ...printed])].sort((a, b) => a - b);
  const next = p.revealOrder.find(i => !shown.includes(i));
  if (next === undefined) {
    return `Every letter is revealed. ${parLine(p, hints, shown.length)}.`;
  }
  if (!loaded) {
    return "Couldn't read what's been revealed, so nothing was. Try again.";
  }
  // Asked first, as for the next hint: a stray tap would cost par.
  const r = await ctx.sdk.confirm(
    `Reveal a letter? It counts toward par.\n\n${parLine(
      p,
      hints,
      shown.length,
    )}`,
    'Reveal',
    'Close',
  );
  if (!r.ok || r.value !== true) {
    ctx.log.info(TAG, 'reveal: closed');
    return '';
  }
  // Every revealed letter is written again: one erased or lost comes back.
  const boxes = [...shown, next].sort((a, b) => a - b);
  // The owner's ink in the box goes in the same write (owner, 2026-12-08):
  // the strokes that start in it, seen now; one written since stays.
  const target: MarksTarget = {
    ...lettersTarget(w),
    ink: w.layout.boxes[next],
    inkAnyLength: true,
  };
  const ink = (await scanMarks(ctx, target, {dots: false, ink: true}))?.ink;
  await tidyTapDots(ctx, w);
  const outcome = await writeMarks(
    ctx,
    target,
    () => letterElements(ctx, w, boxes),
    {verify: true, keepDots: true, removeInk: ink ?? []},
  );
  const placed = outcome === 'done' || outcome === 'unverified';
  if (placed && (ink?.length ?? 0) > 0) {
    // A write that removes a stroke redraws only that stroke's patch
    // (SDK-NOTES): the letter shows once a write that removes none redraws
    // the page.
    const again = await writeMarks(
      ctx,
      hairlineTarget(w),
      () => hairline(ctx, w),
      {keepDots: true},
    );
    ctx.log.info(TAG, 'page redrawn', {after: 'ink', again});
  }
  let kept = false;
  if (placed) {
    // Every letter on the page is kept as revealed, the new one too.
    const keys = boxes.map(i => `letter${i + 1}`);
    state.revealed = [
      ...state.revealed,
      ...keys.filter(k => !state.revealed.includes(k)),
    ];
    kept = await saveState(ctx, state);
  }
  // Counts only: never which letter, nor which box.
  ctx.log.info(TAG, 'letter revealed', {
    revealed: placed ? boxes.length : shown.length,
    of: p.answer.length,
    onlyOnPage: shown.length - saved.length,
    inkStrokes: ink?.length ?? 'unread',
    orderFrom: p.revealOrderFrom ?? 'none',
    marked: outcome,
    kept,
  });
  return outcome === 'no tap marks'
    ? 'The page changed while REVEAL ran, so nothing was revealed. Try again.'
    : !placed
    ? "Couldn't print the letter on the page, so none was revealed. Try again."
    : kept
    ? ''
    : 'The letter is printed, but saving that it was revealed failed: the next REVEAL may print the same letter again.';
}
