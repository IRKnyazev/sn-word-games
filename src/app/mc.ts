/**
 * Minute Cryptic on the device (M-C.1): today's page, HINT and CHECK.
 *
 * - Today's Minute Cryptic: the site's puzzle for today (kept privately; it
 *   holds the answer and hints), a page drawn on the device, a note
 *   "Minute Cryptic - YYYY-MM-DD".
 * - HINT shows the next hint in the dialog, its clue parts in bold (owner's
 *   choice, M-C.0). Once one is seen, HINT shows it again and asks before
 *   giving the next (each counts toward par).
 * - CHECK reads the boxes as one word (square by square where that doesn't
 *   fit), asks "Is this what you wrote?", then draws a tick or a cross.
 * - Logs never contain the clue, a hint, the answer or what was read: only
 *   counts and timings. Hints used are kept in the state as "hint1"….
 */
import {GLYPH_SETS} from '../assets/glyphs.generated';
import {anchorMark, crossMarks, tickMarks} from '../games/mini';
import {assignStrokes, type StrokeBox} from '../ink/assign';
import {detectFrameFromMany, toPagePx} from '../ink/frame';
import {containsRect, outset, type Rect, type Size} from '../layout/geometry';
import {MC_LAYOUT_VERSION, mcLayout, type McLayout} from '../layout/mc';
import {MANTA_PAGE} from '../layout/probe';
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
import {renderLayout} from '../render/raster';
import {localDate, noteDir, templateDir} from '../sdk/paths';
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
  writeMarks,
  type MarksTarget,
} from './mini';

const TAG = 'mc';

export function mcNotePath(date: string, root: string): string {
  return `${noteDir(root)}/Minute Cryptic - ${date}.note`;
}

export function mcDateFromPath(path: string | null | undefined): string | null {
  const m =
    /\/Note\/SupernotePuzzles\/Minute Cryptic - (\d{4}-\d{2}-\d{2})\.note$/i.exec(
      path ?? '',
    );
  return m ? m[1] : null;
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
  const png = encodeGreyAsRgbPng(canvas.pixels, canvas.width, canvas.height);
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
  const notePath = mcNotePath(date, root);
  await ctx.files.mkdir(noteDir(root));
  if (await ctx.files.exists(notePath)) {
    ctx.log.info(TAG, 'note exists, reopening');
  } else {
    const template = await drawMcTemplate(ctx, kept);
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
    ? `${mcTitle(date)}: write the answer in the boxes, then tap CHECK.`
    : `Made "Minute Cryptic - ${date}"; open it from Note/SupernotePuzzles.`;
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

async function saveState(ctx: ProbeContext, state: PuzzleState) {
  try {
    await ctx.store.save(state);
  } catch (e) {
    ctx.log.warn(TAG, `state: ${e instanceof Error ? e.name : 'error'}`);
  }
}

/** How many hints the owner has seen. */
export function hintsUsed(state: PuzzleState): number {
  return state.revealed.filter(k => /^hint\d+$/.test(k)).length;
}

const parLine = (p: McPuzzle, hints: number) =>
  `Hints used: ${hints} of ${p.hints.length}${
    p.par !== null ? ` · par ${p.par}` : ''
  }`;

/**
 * HINT. The first tap shows hint 1. After that the latest hint is shown
 * again with a question: the next one only on "Next hint". Returns the text
 * for the dialog ('' when the owner chose to close it).
 */
export async function hintMc(ctx: ProbeContext): Promise<string> {
  const w = await currentMcPage(ctx);
  if (typeof w === 'string') {
    return w;
  }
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
      )}`;
    }
    const r = await ctx.sdk.confirm(
      `${hintPrompt(p, used)}\n\n${parLine(p, used)}. Show hint ${
        used + 1
      }? It counts toward par.`,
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
  return `${hintPrompt(p, show)}\n\n${parLine(p, show)}`;
}

export interface AnswerRead {
  /** One per box: the letter read, or null. */
  letters: (string | null)[];
  hasInk: boolean[];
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

/** Our marks: the tick or cross at the verdict spot, and the hairline. */
export function mcTarget(w: McPage): MarksTarget {
  const verdict = outset(w.layout.verdict, 8);
  const anchor = outset(w.layout.anchorZone, 4);
  return {
    path: w.path,
    page: w.page,
    buttons: w.layout.page.zones.map(z => outset(z.rect, 4)),
    // Straight lines in our pen and colours, as the Mini's marks.
    isOurs: (i: ElementInfo) =>
      i.type === ELEMENT_TYPE.geometry &&
      i.geometryType === 'straightLine' &&
      i.penType === 10 &&
      MARK_COLOURS.has(i.penColor ?? -1) &&
      i.bounds !== null &&
      (i.numInPage ?? 0) >= 1 &&
      (i.layer === undefined || i.layer === 0) &&
      (containsRect(verdict, i.bounds) ||
        (i.penColor === 0xfe && containsRect(anchor, i.bounds))),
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
      i.penColor === 0xfe &&
      i.bounds !== null &&
      containsRect(anchor, i.bounds),
  };
}

function verdictMarks(w: McPage, right: boolean) {
  const r: Rect = w.layout.verdict;
  return [
    ...(right ? tickMarks(r) : crossMarks(r)),
    ...anchorMark(w.layout.anchorZone),
  ];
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
    return recognitionFailedMessage(read.failures);
  }
  const inked = read.hasInk.filter(Boolean).length;
  const known = read.letters.filter(Boolean).length;
  ctx.log.info(TAG, 'answer read', {
    boxes: read.letters.length,
    inked,
    letters: known,
    asWord: read.wholeWord,
    strokes: read.strokes,
    calls: read.calls,
    failures: read.failures,
    ms: read.ms,
  });
  if (inked === 0) {
    return 'Write your answer in the boxes, one letter per box, then tap CHECK.';
  }
  const written = asWritten(read.letters, read.hasInk, p.words);
  if (known < read.letters.length) {
    return `Read so far: ${written}\n(? couldn't be read, · is empty.) Fill every box, rewrite any unclear letter, then tap CHECK again.`;
  }
  const {state, loaded} = await loadState(ctx, w);
  if (state.confirmed.answer !== written) {
    const answer = await askToConfirm(ctx, [
      `${written} ${enumeration(p.words)}`,
    ]);
    ctx.log.info(TAG, 'asked to confirm', {answer});
    if (answer !== 'check') {
      return stoppedMessage(answer);
    }
    state.confirmed.answer = written;
  }
  const right = read.letters.join('') === p.answer;
  // A write that removes a stroke (a pen tap's dot) redraws only that
  // stroke's patch on screen (SDK-NOTES; build 1085: the old tick stayed
  // after a cross replaced it). So the dots go first, in a write of their
  // own (with our hairline: a batch can't be empty), and the verdict's
  // write, which removes no stroke, redraws the page.
  const tidied = await writeMarks(
    ctx,
    hairlineTarget(w),
    () => createGeometry(ctx, w.page, anchorMark(w.layout.anchorZone)),
    {onlyIfTapMarks: true},
  );
  if (tidied !== 'no tap marks') {
    ctx.log.info(TAG, `tap dots first: ${tidied}`);
  }
  const outcome = await writeMarks(
    ctx,
    mcTarget(w),
    () => createGeometry(ctx, w.page, verdictMarks(w, right)),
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
    marked: outcome,
  });
  const summary = right
    ? `Solved! ${parLine(p, hints)}.`
    : `Not right yet. ${parLine(p, hints)}. HINT gives ${
        hints < p.hints.length ? 'the next hint' : 'the hints again'
      }.`;
  return outcome === 'done' || outcome === 'unverified'
    ? summary
    : `${summary}\n(Couldn't update the mark on the page.)`;
}

/** REVEAL: letters come in the next build (M-C.2). */
export async function revealMc(ctx: ProbeContext): Promise<void> {
  ctx.log.info(TAG, 'reveal: not in this build');
  await ctx.sdk.showDialog(
    "REVEAL isn't ready yet for Minute Cryptic: it comes in the next build. HINT and CHECK work.",
    false,
  );
}
