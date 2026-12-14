/**
 * Playing a Mini on the device: start the note, CHECK, reveal. Uses the SDK
 * only through the interfaces in ../sdk/types, so it runs against fakes in
 * tests.
 *
 * CHECK never saves the note. It reads strokes, recognises each entry, then
 * replaces our own marks (geometry in our mark zones) in one batch update
 * (decision of 2026-11-27). The only ink it ever removes is pen-tap marks
 * (smaller than TAP_MARK_PX) wholly inside the printed buttons (owner's
 * decision of 2026-11-28), and the owner's letters where the plugin prints
 * the answer: a solved grid's in black, a revealed square's in grey (owner,
 * 2026-12-09).
 */
import {
  clueStrikes,
  inkTicks,
  nextTicked,
  strikeZone,
  sameStroke,
  ticksFromMemory,
  TICK_MEMORY_ZONE,
  TICK_REACH_PX,
  type InkStroke,
} from '../games/ticks';
import {
  anchorMark,
  checkSummary,
  clueOnShow,
  inMarkZone,
  judgePuzzle,
  marksFor,
  outlinedFrom,
  tickLinesOf,
  type CheckResult,
} from '../games/mini';
import {
  cluePopup,
  describeHit,
  hitAt,
  nextOutline,
  sameEntries,
  type CrosswordHit,
} from '../games/select';
import {
  boundsOfPoints,
  contains,
  containsRect,
  outset,
  type Point,
  type Rect,
  type Size,
} from '../layout/geometry';
import {
  gridRect,
  MIDI_TAB_ZONES,
  miniLayout,
  overlayLayout,
  printedLetterRect,
  PRINTED_LETTER_FILL,
  REVEALED_LETTER_GREY,
  REVEALED_LETTER_INSET,
  revealedLetterRect,
  type MidiFixed,
  type MiniLayout,
} from '../layout/mini';
import {MANTA_PAGE} from '../layout/page';
import {assignStrokes, type StrokeBox} from '../ink/assign';
import {detectFrameFromMany, toPagePx} from '../ink/frame';
import {
  calibrateSetRange,
  message,
  movePoints,
  rowOffsets,
  samePoint,
  type EndIndex,
} from '../ink/relayout';
import {cellKey, whiteCells, type GridPuzzle} from '../model/grid';
import {setRoute} from '../ui/route';
import {askToConfirm, stoppedMessage} from './confirm';
import {sayOverNote, waitForNote} from './notes';
import {
  isLetter,
  acrossDecides,
  letterTokens,
  mapEntryToCells,
  maskReading,
  needsSingle,
  shownLetter,
  type CellReadings,
} from '../recognise/entries';
import {keepReading, keptReading, readingKey} from '../recognise/cache';
import {
  recogniseResilient,
  type RecogniseOutcome,
  type ResilientResult,
} from '../recognise/resilient';
import {GLYPH_SETS} from '../assets/glyphs.generated';
import {encodeBase64} from '../render/base64';
import {capitalCanvas} from '../render/capital';
import {GlyphLibrary} from '../render/glyphs';
import {contentId10, encodeGreyAsRgbPng} from '../render/png';
import {renderLayout} from '../render/raster';
import {nytPuzzleId} from '../nyt/mini';
import {gameNoteOf, templateDir} from '../sdk/paths';
import {describe} from '../sdk/result';
import {ELEMENT_TYPE, type ElementLike} from '../sdk/types';
import type {ProbeContext} from '../probes/context';
import {
  describeAll,
  infoMarkKind,
  MARK_NEAR_PX,
  markKind,
  markOffset,
  widthsAgree,
  type ElementInfo,
} from '../probes/elements';
import {loadOrRecoverMini} from '../puzzles/recover';
import {recognisedText} from '../recognise/text';
import {emptyState, type PuzzleState} from '../state/store';

const TAG = 'mini';

/**
 * The puzzle id a note path belongs to, or null: a day's folder names the
 * NYT's puzzle of that date; the old notes folder named the id.
 */
export function puzzleIdFromPath(
  path: string | null | undefined,
): string | null {
  const n = gameNoteOf(path);
  if (
    !n ||
    (n.game !== 'Mini' && n.game !== 'Midi' && n.game !== 'Crossword')
  ) {
    return null;
  }
  return n.old
    ? n.key
    : nytPuzzleId(
        n.key,
        n.game === 'Midi' ? 'midi' : n.game === 'Crossword' ? 'daily' : 'mini',
      );
}

/**
 * The puzzle a page template name belongs to ("user_mini-sample-1-<sha>",
 * "user_daily-nyt-daily-<date>-<sha>"). A Crossword's clue pages
 * ("user_xwclues-<date>-p1-<sha>") aren't the puzzle's page.
 */
export function puzzleIdFromTemplate(name: unknown): string | null {
  if (typeof name !== 'string' || name.includes('xwclues-')) {
    return null;
  }
  const m =
    /(?:mi[nd]i|daily)-(?:L\d+c\d+s\d-)?([A-Za-z0-9_-]+?)-[0-9a-f]{10}$/.exec(
      name,
    );
  return m ? m[1] : null;
}

/** A Midi's printed layout, from its template's name ("midi-L1c120s1-…"). */
export function midiLayoutFromTemplate(name: unknown): MidiFixed | null {
  if (typeof name !== 'string') {
    return null;
  }
  const m = /midi-L(\d)c(\d+)s(\d)-/.exec(name);
  return m
    ? {version: Number(m[1]), cell: Number(m[2]), style: Number(m[3])}
    : null;
}

export function isPuzzleNotePath(path: string | null | undefined): boolean {
  return puzzleIdFromPath(path) !== null;
}

export interface PuzzlePage {
  path: string;
  page: number;
  size: Size;
  puzzle: GridPuzzle;
  layout: MiniLayout;
}

/** The open puzzle page, or a message saying why there isn't one. */
export async function currentPuzzlePage(
  ctx: ProbeContext,
): Promise<PuzzlePage | string> {
  const pathRes = await ctx.sdk.getCurrentFilePath();
  const pageRes = await ctx.sdk.getCurrentPageNum();
  if (!pathRes.ok || !pageRes.ok) {
    return `Couldn't tell which note is open (${describe(
      pathRes.ok ? pageRes : pathRes,
    )}).`;
  }
  const path = pathRes.value;
  const page = pageRes.value;
  const tpl = await ctx.sdk.getNotePageTemplate(path, page);
  const name = tpl.ok ? (tpl.value as {name?: unknown} | null)?.name : null;
  // A page added to the note has another template: it isn't the puzzle.
  // The note's name is used only when the template can't be read.
  const id =
    typeof name === 'string'
      ? puzzleIdFromTemplate(name)
      : puzzleIdFromPath(path);
  // A kept copy gone (an update empties the plugin's folder) is fetched again.
  const puzzle = id ? await loadOrRecoverMini(ctx, id) : null;
  if (typeof puzzle === 'string') {
    return puzzle;
  }
  if (!puzzle) {
    return 'This page is not a puzzle.';
  }
  const sizeRes = await ctx.sdk.getPageSize(path, page);
  const size: Size =
    sizeRes.ok && sizeRes.value?.width > 0
      ? {width: sizeRes.value.width, height: sizeRes.value.height}
      : MANTA_PAGE;
  // A Midi's layout as printed, when its template says (see MidiFixed).
  const fixed = typeof name === 'string' ? midiLayoutFromTemplate(name) : null;
  return {
    path,
    page,
    size,
    puzzle,
    layout: miniLayout(puzzle, size, fixed ?? undefined),
  };
}

export interface ReadResult {
  readings: Record<string, CellReadings>;
  /** Raw text read per entry (the owner's ink). Only ever logged masked. */
  entryText: Record<string, string>;
  strokes: number;
  dots: number;
  unassigned: number;
  calls: number;
  /** Recognition calls that failed, by error code. */
  failures: Record<string, number>;
  ms: number;
  /**
   * Squares whose letter the plugin printed (not read): when the grid was
   * solved, or in grey when it was revealed.
   */
  printed: number;
  /** Squares holding a revealed letter, printed in grey. */
  greyLetters: string[];
}

/** Strokes smaller than this in both directions are dots (e.g. a stray pen tap). */
export const DOT_PX = 15;

interface RowReading {
  /** How setRange counts its end index (learnt on scratch), or null. */
  mode: EndIndex | null;
  /** Set when a moved copy couldn't be put back: read columns from then on. */
  broken: boolean;
}

/**
 * Learns how to move stroke copies, on scratch strokes the plugin creates
 * (never on copies of the owner's ink). Cheap: two scratch strokes.
 */
async function learnRows(
  ctx: ProbeContext,
  w: PuzzlePage,
): Promise<RowReading> {
  const scratch: ElementLike[] = [];
  try {
    const mode = await calibrateSetRange<Point>(
      async () => {
        const r = await ctx.sdk.createStrokeElement(w.page);
        if (!r.ok) {
          return null;
        }
        scratch.push(r.value);
        return r.value.stroke?.points ?? null;
      },
      i => ({x: 100 + i, y: 200 + i}),
      samePoint,
    );
    if (!mode) {
      ctx.log.warn(
        TAG,
        "rows: couldn't learn setRange; reading Down entries as columns",
      );
    }
    return {mode, broken: false};
  } finally {
    ctx.sdk.recycle(scratch);
  }
}

/**
 * Reads the squares: one recognition per entry, mapped back to the squares.
 * Down entries are read laid out as a row (private copies, never the page),
 * falling back to the column, and only where the Across readings leave a
 * square undecided (acrossDecides). A square is read on its own only where that
 * could change its verdict (see needsSingle and judgeCell: Across > Down >
 * the square alone).
 */
/** How a read ahead of CHECK (app/readahead) runs readSquares. */
export interface ReadOptions {
  /** Asked before each recognition: true stops the read (READ_STOPPED). */
  stop?: () => boolean;
  /**
   * Reading ahead: only entries with ink in every square, none through
   * `writing` (the square of the last pen lift: its word is being
   * written), and no square read on its own in an entry left unread. What
   * is read is kept for CHECK; CHECK itself reads everything.
   */
  ahead?: {writing: string | null};
}

/** What readSquares returns when `stop` stopped it. */
export const READ_STOPPED = 'Reading stopped.';

const STOP = Symbol('stop');

export async function readSquares(
  ctx: ProbeContext,
  w: PuzzlePage,
  opts: ReadOptions = {},
): Promise<ReadResult | string> {
  const ahead = opts.ahead;
  // Reading ahead: the squares of entries left for CHECK.
  const left = new Set<string>();
  // Between reads only: a Down entry's moved copies are always put back.
  const halt = () => {
    if (opts.stop?.()) {
      throw STOP;
    }
  };
  const t0 = ctx.now();
  const elRes = await ctx.sdk.getElements(w.page, w.path);
  if (!elRes.ok) {
    return `Couldn't read the page: ${describe(elRes)}`;
  }
  const elements = elRes.value;
  try {
    const infos = await describeAll(elements);
    const unreadable = infos.filter(i => i.readError !== undefined).length;
    if (unreadable > 0) {
      ctx.log.warn(TAG, `${unreadable} strokes couldn't be read; skipped`);
    }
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
    let dots = 0;
    for (const i of strokeIdx) {
      const b = infos[i].bounds;
      if (!b) {
        continue;
      }
      const px = toPagePx(b, frame, w.size);
      if (px.right - px.left < DOT_PX && px.bottom - px.top < DOT_PX) {
        dots++;
        continue;
      }
      boxes.push({index: i, bounds: px});
    }
    const assignment = assignStrokes(boxes, w.layout.page.cells);
    // A square printed when the grid was solved, or revealed and printed in
    // grey, counts as its answer; ink written over it later isn't read.
    const letters = lettersOnPage(w, infos);
    const printed = new Set([...letters.black, ...letters.grey]);
    for (const k of printed) {
      assignment.byCell.delete(k);
    }
    ctx.log.info(TAG, `read ${strokeIdx.length} strokes (frame ${frame})`, {
      cellsWithInk: assignment.byCell.size,
      dotsIgnored: dots,
      unassigned: assignment.unassigned.length,
      ambiguous: assignment.ambiguous.length,
      ...(printed.size > 0 ? {printed: printed.size} : {}),
    });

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
    // Ink unchanged since an earlier CHECK isn't read again (recognise/cache).
    let reused = 0;
    const keyOf = (how: string, keys: readonly string[]) =>
      readingKey(
        `${w.path}#${w.page}`,
        how,
        keys.flatMap(k => (assignment.byCell.get(k) ?? []).map(i => infos[i])),
      );
    const kept = (key: string): ResilientResult | null => {
      const text = keptReading(key);
      if (text === undefined) {
        return null;
      }
      reused++;
      return {text, calls: 0, failures: [], partial: false, ms: 0};
    };
    const keep = (key: string, r: ResilientResult) => {
      if (!r.partial && r.failures.length === 0) {
        keepReading(key, r.text);
      }
      return r;
    };
    const readings: Record<string, CellReadings> = {};
    for (const cell of w.layout.page.cells) {
      readings[cell.id] = {hasInk: assignment.byCell.has(cell.id)};
    }

    const entryText: Record<string, string> = {};
    const needSingle = new Set<string>();
    // Learnt only if a Down entry is read as a row.
    let learnt: RowReading | null = null;
    const rectOf = new Map(w.layout.page.cells.map(c => [c.id, c.rect]));

    /**
     * A Down entry read as a row: the plugin's private copies of its strokes
     * are moved into a row, read, and put back (never the page). Null if the
     * copies couldn't be moved, so the column is read instead.
     */
    const readAsRow = async (keys: string[]) => {
      const key = keyOf('row', keys);
      const hit = kept(key);
      if (hit) {
        return hit;
      }
      learnt ??= await learnRows(ctx, w);
      const rows = learnt;
      if (!rows.mode || rows.broken) {
        return null;
      }
      const offs = rowOffsets(
        keys.map(k => rectOf.get(k) as Rect),
        w.size.width,
      );
      const restores: (() => Promise<void>)[] = [];
      let why: string | null = null;
      for (let i = 0; i < keys.length && !why; i++) {
        const d = offs[i];
        for (const el of strokesOf(keys[i])) {
          const m = await movePoints<Point>(
            el.stroke?.points,
            p => ({x: p.x + d.dx, y: p.y + d.dy}),
            samePoint,
            rows.mode,
          );
          if (m.ok) {
            restores.push(m.restore);
            continue;
          }
          why = m.why;
          if (m.fatal) {
            rows.broken = true;
          }
          break;
        }
      }
      const r = why ? null : keep(key, await run(keys.flatMap(strokesOf)));
      for (const restore of restores.reverse()) {
        try {
          await restore();
        } catch (e) {
          rows.broken = true;
          why ??= message(e);
        }
      }
      if (rows.broken) {
        ctx.log.warn(
          TAG,
          `rows: a stroke copy couldn't be put back (${why}); reading columns from here on`,
        );
      } else if (why) {
        ctx.log.info(
          TAG,
          `rows: couldn't move the copies (${why}); reading the column`,
        );
      }
      return r;
    };

    // Across first: where every square of a Down entry already has the
    // answer read Across, reading the Down entry can't change a verdict
    // (acrossDecides), so it isn't read (about 0.6 s each on the Manta).
    const across = w.puzzle.entries.filter(e => e.direction === 'across');
    const down = w.puzzle.entries.filter(e => e.direction !== 'across');
    let downSkipped = 0;
    for (const e of [...across, ...down]) {
      const keys = e.cells.map(cellKey);
      const hasInk = keys.map(k => readings[k].hasInk);
      if (!hasInk.some(Boolean)) {
        continue;
      }
      if (
        ahead &&
        (!hasInk.every(Boolean) ||
          (ahead.writing !== null && keys.includes(ahead.writing)))
      ) {
        keys.forEach(k => left.add(k));
        continue;
      }
      if (
        e.direction === 'down' &&
        e.cells.every((c, i) =>
          acrossDecides(readings[keys[i]], w.puzzle.solution[c.row][c.col]),
        )
      ) {
        downSkipped++;
        continue;
      }
      const inked = hasInk.filter(Boolean).length;
      // A partial reading (part of it failed) may be misaligned: don't map it.
      const mapOf = (r: {text: string; partial: boolean}) =>
        r.partial
          ? null
          : mapEntryToCells(letterTokens(r.text), hasInk, r.text);
      const logRead = (
        how: string,
        r: {text: string; partial: boolean; ms: number},
        mapped: unknown,
      ) =>
        ctx.log.info(
          TAG,
          `${e.id}${how}: ${mapped ? 'mapped' : 'not mapped'}`,
          {
            letters: letterTokens(r.text).length,
            inked,
            partial: r.partial || undefined,
            // The shape of an unmapped reading, letters hidden ("A\nA\n+\nA").
            shape: mapped ? undefined : maskReading(r.text),
            ms: r.ms,
          },
        );

      // Down entries are read as a row first (P7: a column reads as single
      // letters with no word context); the column if the row doesn't map.
      let used: {text: string; partial: boolean} | null = null;
      let mapped: (string | null)[] | null = null;
      halt();
      if (e.direction === 'down') {
        const row = await readAsRow(keys);
        if (row) {
          const m = mapOf(row);
          logRead(' as a row', row, m);
          if (m) {
            used = row;
            mapped = m;
          }
        }
      }
      if (!used) {
        const key = keyOf(e.direction, keys);
        halt();
        const r = kept(key) ?? keep(key, await run(keys.flatMap(strokesOf)));
        mapped = mapOf(r);
        logRead(e.direction === 'down' ? ' as a column' : '', r, mapped);
        used = r;
      }
      entryText[e.id] = used.text;
      keys.forEach((k, i) => {
        if (hasInk[i] && mapped) {
          readings[k][e.direction] = mapped[i] ?? undefined;
        }
      });
    }
    if (downSkipped > 0) {
      ctx.log.info(TAG, 'Down entries Across already decides: not read', {
        count: downSkipped,
      });
    }

    // Read a square on its own only where that could change its verdict
    // (needsSingle): no word reading, a Down reading that isn't the answer,
    // or Across and Down disagreeing with Down on the answer.
    for (const c of whiteCells(w.puzzle)) {
      const k = cellKey(c);
      const r = readings[k];
      if (r && needsSingle(r, w.puzzle.solution[c.row][c.col])) {
        needSingle.add(k);
      }
    }
    for (const k of needSingle) {
      if (left.has(k)) {
        continue;
      }
      const key = keyOf('single', [k]);
      halt();
      const r = kept(key) ?? keep(key, await run(strokesOf(k)));
      const t = letterTokens(r.text);
      readings[k].single = t.length === 1 ? t[0] : undefined;
      ctx.log.info(TAG, `square ${k} read on its own`, {
        letters: t.length,
        ms: r.ms,
      });
    }
    if (reused > 0) {
      ctx.log.info(TAG, 'readings reused: ink unchanged since a CHECK', {
        count: reused,
      });
    }
    for (const c of whiteCells(w.puzzle)) {
      const k = cellKey(c);
      if (printed.has(k)) {
        readings[k] = {
          hasInk: true,
          across: w.puzzle.solution[c.row][c.col],
          printed: true,
        };
      }
    }
    return {
      readings,
      entryText,
      strokes: strokeIdx.length,
      dots,
      unassigned: assignment.unassigned.length,
      calls,
      failures,
      ms: ctx.now() - t0,
      printed: printed.size,
      greyLetters: [...letters.grey],
    };
  } catch (e) {
    if (e === STOP) {
      return READ_STOPPED;
    }
    throw e;
  } finally {
    ctx.sdk.recycle(elements);
  }
}

type MarkSpec = Parameters<ProbeContext['sdk']['insertGeometry']>[0];

export const MARK_COLOURS = new Set([0x00, 0x9d, 0xfe]);

/** Our marks: straight fineliner lines in our colours, inside a mark zone. */
export function isOurMark(w: PuzzlePage, i: ElementInfo): boolean {
  return (
    i.type === ELEMENT_TYPE.geometry &&
    i.geometryType === 'straightLine' &&
    i.penType === 10 &&
    MARK_COLOURS.has(i.penColor ?? -1) &&
    (i.layer === undefined || i.layer === 0) &&
    i.bounds !== null &&
    (i.numInPage ?? 0) >= 1 &&
    inMarkZone(w.layout, i.bounds)
  );
}

/**
 * A page whose marks a game manages (Mini, Wordle): which of its geometry
 * and picture elements are ours, and where its printed buttons are (for
 * tidying pen-tap marks).
 */
export interface MarksTarget {
  path: string;
  page: number;
  buttons: Rect[];
  isOurs(i: ElementInfo): boolean;
  /**
   * Where the owner's ticks may be (a Midi's clue panel): strokes that
   * start here are read in full when a scan asks for ink.
   */
  ink?: Rect;
  /**
   * Read ink strokes of any length there (handwriting: a box REVEAL fills),
   * not only those short enough to be a tick or a tap.
   */
  inkAnyLength?: boolean;
  /** A tap mark is smaller than this both ways (default TAP_MARK_PX). */
  dotPx?: number;
}

export function miniTarget(w: PuzzlePage): MarksTarget {
  const tabs = w.layout.cluePanel ? MIDI_TAB_ZONES : [];
  return {
    path: w.path,
    page: w.page,
    buttons: [...w.layout.page.zones, ...tabs].map(z => outset(z.rect, 4)),
    isOurs: i => isOurMark(w, i) || isPanelPicture(w, i),
  };
}

const sameRect = (a: Rect, b: Rect) =>
  Math.abs(a.left - b.left) <= 2 &&
  Math.abs(a.top - b.top) <= 2 &&
  Math.abs(a.right - b.right) <= 2 &&
  Math.abs(a.bottom - b.bottom) <= 2;

/**
 * A picture laid over a Midi's clue panel or tabs (Down on show). Found by
 * position, as the note keeps its own copy of a picture (M3.1).
 */
export function isPanelPicture(w: PuzzlePage, i: ElementInfo): boolean {
  const cp = w.layout.cluePanel;
  return (
    !!cp &&
    i.type === ELEMENT_TYPE.picture &&
    i.bounds !== null &&
    (i.numInPage ?? 0) >= 1 &&
    (i.layer === undefined || i.layer === 0) &&
    (sameRect(i.bounds, cp.rect) ||
      (cp.version === 2
        ? sameRect(i.bounds, cp.tabsRect)
        : sameRect(i.bounds, cp.tabs.across.rect) ||
          sameRect(i.bounds, cp.tabs.down.rect)))
  );
}

/**
 * Each white square's letter rect, by cell key: where a solved grid's black
 * letter goes, or (`grey`) a revealed square's.
 */
function letterRects(w: PuzzlePage, grey = false): [string, Rect][] {
  const at = grey ? revealedLetterRect : printedLetterRect;
  return whiteCells(w.puzzle).flatMap(c => {
    const cell = w.layout.cellRects[c.row]?.[c.col];
    return cell ? [[cellKey(c), at(cell)] as [string, Rect]] : [];
  });
}

export interface LettersOnPage {
  /** Printed in black when the grid was solved. */
  black: Set<string>;
  /** Printed in grey when the square was revealed. */
  grey: Set<string>;
}

/**
 * The squares holding our printed letters, found by position (the note
 * keeps its own copy of a picture): black where the solved grid was
 * printed, grey where a square was revealed.
 */
export function lettersOnPage(
  w: PuzzlePage,
  infos: readonly ElementInfo[],
): LettersOnPage {
  const pics = infos.filter(
    i =>
      i.type === ELEMENT_TYPE.picture &&
      i.bounds !== null &&
      (i.numInPage ?? 0) >= 1 &&
      (i.layer === undefined || i.layer === 0),
  );
  const at = (grey: boolean) =>
    new Set(
      pics.length === 0
        ? []
        : letterRects(w, grey)
            .filter(([, r]) => pics.some(i => sameRect(i.bounds as Rect, r)))
            .map(([k]) => k),
    );
  return {black: at(false), grey: at(true)};
}

/** One of our black letters, printed when the grid was solved. */
function isPrintedLetter(w: PuzzlePage, i: ElementInfo): boolean {
  return lettersOnPage(w, [i]).black.size > 0;
}

/** One of our grey letters, printed when a square was revealed. */
function isRevealedLetter(w: PuzzlePage, i: ElementInfo): boolean {
  return lettersOnPage(w, [i]).grey.size > 0;
}

const letterPaths = new Map<string, string>();

/**
 * A printed letter's picture: a capital on white (see-through on the page,
 * so the square's number and lines show), black, or grey for a revealed
 * square (the same size in its smaller rect), drawn on the device once and
 * kept. Its name is its content only: it mustn't say which letter it is,
 * nor whether it was revealed (shared storage).
 */
async function printedLetterPng(
  ctx: ProbeContext,
  letter: string,
  size: Size,
  grey = false,
): Promise<string> {
  const k = `${letter}-${size.width}x${size.height}-${grey ? 'g' : 'b'}`;
  const hit = letterPaths.get(k);
  if (hit && (await ctx.files.exists(hit))) {
    return hit;
  }
  glyphs ??= new GlyphLibrary(GLYPH_SETS);
  const c = capitalCanvas(glyphs, letter, size, {
    fill: grey
      ? (PRINTED_LETTER_FILL * (size.height + 2 * REVEALED_LETTER_INSET)) /
        size.height
      : PRINTED_LETTER_FILL,
    ink: grey ? REVEALED_LETTER_GREY : 0,
    background: 0xff,
  });
  const png = encodeGreyAsRgbPng(c.pixels, c.width, c.height, c.changed);
  const root = ctx.files.externalRoot;
  const path = `${templateDir(root)}/xletter-${contentId10(png)}.png`;
  if (!(await ctx.files.exists(path))) {
    await ctx.files.mkdir(templateDir(root));
    await ctx.files.writeBase64(path, encodeBase64(png));
  }
  letterPaths.set(k, path);
  return path;
}

/** For tests: forget the printed letters' pictures made so far. */
export function clearLetterCache(): void {
  letterPaths.clear();
}

/**
 * The answer's letters as pictures in the squares given: black, or grey
 * for those in `grey`. All or nothing: null if one couldn't be made.
 */
async function createLetters(
  ctx: ProbeContext,
  w: PuzzlePage,
  keys: readonly string[],
  grey: ReadonlySet<string>,
): Promise<ElementLike[] | null> {
  const black = new Map(letterRects(w));
  const greyAt = new Map(letterRects(w, true));
  const out: ElementLike[] = [];
  try {
    for (const k of keys) {
      const rect = grey.has(k) ? greyAt.get(k) : black.get(k);
      if (!rect) {
        continue;
      }
      const [row, col] = k.split('-').map(Number);
      ctx.state.heartbeat(ctx.now());
      const path = await printedLetterPng(
        ctx,
        w.puzzle.solution[row][col],
        {width: rect.right - rect.left, height: rect.bottom - rect.top},
        grey.has(k),
      );
      const el = await ctx.sdk.createPictureElement(path, rect, w.page);
      if (!el.ok) {
        // The code only: a message could name the file.
        ctx.log.warn(TAG, `letter picture failed (${el.code ?? '-'})`);
        ctx.sdk.recycle(out);
        return null;
      }
      out.push(el.value);
    }
  } catch (e) {
    ctx.log.warn(TAG, `letters: ${e instanceof Error ? e.name : 'error'}`);
    ctx.sdk.recycle(out);
    return null;
  }
  return out;
}

/** A stroke whose middle is in one of `rects`. */
const centreIn =
  (rects: readonly Rect[]) =>
  (s: InkStroke): boolean => {
    const x = (s.bounds.left + s.bounds.right) / 2;
    const y = (s.bounds.top + s.bounds.bottom) / 2;
    return rects.some(
      r => x >= r.left && x < r.right && y >= r.top && y < r.bottom,
    );
  };

const union = (a: Rect, b: Rect): Rect => ({
  left: Math.min(a.left, b.left),
  top: Math.min(a.top, b.top),
  right: Math.max(a.right, b.right),
  bottom: Math.max(a.bottom, b.bottom),
});

/**
 * A solved grid: prints the answer in every square and takes the owner's
 * ink in the grid off the page, with the marks, in one write. Revealed
 * squares are printed in grey. Then a write of the hairline alone redraws
 * the page (a write that removes strokes redraws only their patch).
 */
async function printAnswer(
  ctx: ProbeContext,
  w: PuzzlePage,
  marks: MarkSpec[],
  shown: 'across' | 'down',
  removeTicks: readonly InkStroke[],
  revealed: ReadonlySet<string>,
): Promise<MarksOutcome> {
  const grid = gridRect(w.layout);
  const base = tickTarget(w);
  const target: MarksTarget = {
    ...base,
    // Every letter is written again, so the write can count them: a print
    // that didn't all land is made whole, and revealed squares stay grey.
    isOurs: i =>
      base.isOurs(i) || isPrintedLetter(w, i) || isRevealedLetter(w, i),
    ink: base.ink ? union(base.ink, grid) : grid,
    inkAnyLength: true,
  };
  const keys = whiteCells(w.puzzle).map(cellKey);
  const outcome = await writeMarks(
    ctx,
    target,
    async () => {
      const letters = await createLetters(ctx, w, keys, revealed);
      if (letters === null) {
        return [];
      }
      const rest = await createPageMarks(ctx, w, marks, shown);
      if (rest.length === 0) {
        ctx.sdk.recycle(letters);
        return [];
      }
      return [...letters, ...rest];
    },
    {
      removeInk: removeTicks,
      removeInkWhere: centreIn([grid]),
      keepSame: true,
      verify: true,
    },
  );
  if (outcome === 'done' || outcome === 'unverified') {
    const again = await writeMarks(
      ctx,
      hairlineTarget(w),
      () => createGeometry(ctx, w.page, anchorMark(w.layout.anchorZone)),
      {keepDots: true},
    );
    ctx.log.info(TAG, 'page redrawn', {after: 'printing', again});
  }
  return outcome;
}

/**
 * Which list a Midi page shows now: on version 3 pages, the list whose tab
 * carries the chosen tab's picture (Across if none). Version 2 pages always
 * show Across now (their Down picture couldn't hide the printed list).
 */
export function shownList(
  w: PuzzlePage,
  ours: readonly ElementInfo[],
): 'across' | 'down' {
  const cp = w.layout.cluePanel;
  if (!cp || cp.version === 2) {
    return 'across';
  }
  return ours.some(
    i =>
      i.type === ELEMENT_TYPE.picture &&
      i.bounds !== null &&
      sameRect(i.bounds, cp.tabs.down.rect),
  )
    ? 'down'
    : 'across';
}

const panelPaths = new Map<string, string>();

/**
 * The list on show and its chosen tab, as two pictures drawn on the device
 * once and kept (version 3 pages; none on version 2).
 */
async function panelPictures(
  ctx: ProbeContext,
  w: PuzzlePage,
  shown: 'across' | 'down',
): Promise<ElementLike[] | null> {
  const cp = w.layout.cluePanel;
  if (!cp || cp.version === 2) {
    return [];
  }
  const out: ElementLike[] = [];
  for (const [what, shapes, rect] of [
    [`list-${shown}`, cp.lists[shown], cp.rect],
    [`tab-${shown}`, cp.tabs[shown].shapes, cp.tabs[shown].rect],
  ] as const) {
    const k = `${w.puzzle.id}-${what}-${rect.top}-${rect.bottom}`;
    let path = panelPaths.get(k);
    if (!path || !(await ctx.files.exists(path))) {
      ctx.state.heartbeat(ctx.now());
      glyphs ??= new GlyphLibrary(GLYPH_SETS);
      const c = renderLayout(overlayLayout(shapes, rect), glyphs);
      const png = encodeGreyAsRgbPng(c.pixels, c.width, c.height, c.changed);
      const root = ctx.files.externalRoot;
      path = `${templateDir(root)}/mpanel-${contentId10(png)}.png`;
      if (!(await ctx.files.exists(path))) {
        await ctx.files.mkdir(templateDir(root));
        await ctx.files.writeBase64(path, encodeBase64(png));
      }
      panelPaths.set(k, path);
    }
    const el = await ctx.sdk.createPictureElement(path, rect, w.page);
    if (!el.ok) {
      ctx.log.warn(TAG, `panel picture failed (${el.code ?? '-'})`);
      ctx.sdk.recycle(out);
      return null;
    }
    out.push(el.value);
  }
  return out;
}

/** The page's fonts, loaded once: the Midi's lists and printed letters. */
let glyphs: GlyphLibrary | null = null;

/** Geometry marks, plus the Down list's pictures when Down is on show. */
async function createPageMarks(
  ctx: ProbeContext,
  w: PuzzlePage,
  marks: readonly MarkSpec[],
  shown: 'across' | 'down',
): Promise<ElementLike[]> {
  const pics = await panelPictures(ctx, w, shown);
  if (pics === null) {
    return [];
  }
  return [...pics, ...(await createGeometry(ctx, w.page, marks))];
}

/**
 * A page where the owner's ticks become lines through the clues: a Midi with
 * one list at a time, the Mini and the first Midi pages (tickLinesOf).
 */
const hasTicks = (w: PuzzlePage) => tickLinesOf(w.layout) !== null;

/**
 * miniTarget, plus where the owner's ticks are read as ink: a Midi's clue
 * panel, or around the clue boxes where the page prints every clue.
 */
export function tickTarget(w: PuzzlePage): MarksTarget {
  const cp = w.layout.cluePanel;
  if (cp) {
    return cp.version === 3 ? {...miniTarget(w), ink: cp.rect} : miniTarget(w);
  }
  const boxes = Object.values(w.layout.clueBoxes);
  return w.layout.clueLines && boxes.length > 0
    ? {
        ...miniTarget(w),
        ink: outset(boxes.reduce(union), TICK_REACH_PX),
      }
    : miniTarget(w);
}

export interface Ticks {
  ticked: Set<string>;
  /** The owner's tick strokes to take off the page. */
  harvest: InkStroke[];
}

/**
 * The owner's ticks on a scanned page (ticks.ts): remembered by the margin
 * hairlines, less the grey lines erased from the list on show, toggled by
 * the ink ticks in its boxes (with `harvest`; the scan must have read ink).
 */
export function ticksOnPage(
  w: PuzzlePage,
  found: PageMarks,
  shown: 'across' | 'down',
  harvest: boolean,
): Ticks {
  const lines = found.ours.filter(
    i =>
      i.type === ELEMENT_TYPE.geometry &&
      i.penColor === 0xfe &&
      i.bounds !== null &&
      containsRect(TICK_MEMORY_ZONE, i.bounds),
  );
  const remembered = ticksFromMemory(
    w.puzzle,
    lines.map(i => i.bounds as Rect),
  );
  const boxes = new Map(
    w.puzzle.entries
      .filter(e => clueOnShow(w.layout, e, shown) && w.layout.clueBoxes[e.id])
      .map(e => [e.id, w.layout.clueBoxes[e.id]] as const),
  );
  // A clue still shows the owner's tick while its grey line is there (or,
  // on a page from before build 1106, a grey tick in its box).
  const strikes = clueStrikes(tickLinesOf(w.layout) ?? {});
  const holds = (zone: Rect, grey: boolean) =>
    found.ours.some(
      i =>
        i.type === ELEMENT_TYPE.geometry &&
        i.bounds !== null &&
        (!grey || i.penColor === 0x9d) &&
        containsRect(zone, i.bounds),
    );
  const marked = new Set(
    [...boxes]
      .filter(
        ([id, b]) =>
          (strikes[id] ?? []).some(r =>
            holds(outset(strikeZone(r), 4), false),
          ) || holds(outset(b, 4), true),
      )
      .map(([id]) => id),
  );
  const hits = harvest
    ? inkTicks(boxes, found.ink)
    : new Map<string, InkStroke[]>();
  return {
    ticked: nextTicked({
      remembered,
      shown: new Set(boxes.keys()),
      marked,
      inked: hits.keys(),
    }),
    harvest: [...hits.values()].flat(),
  };
}

/**
 * ACROSS or DOWN on a Midi page with one list at a time: shows that list
 * (the Down list is laid over the printed Across one) and redraws the
 * ticks and crosses for it. Returns '' when done, else why not.
 */
export async function switchClues(
  ctx: ProbeContext,
  to: 'across' | 'down',
  opts: {
    /** Where a pen tap touched (its dot is waited for, then removed). */
    penAt?: Point;
    /** The note was just made: nothing of the owner's is on it yet. */
    fresh?: boolean;
    /**
     * The tap waited behind another switch, which has usually taken its dot
     * out already: one read, no wait (build 1074: 1.2 s lost each time).
     */
    waited?: boolean;
    /**
     * The note just opened: switch only once the device reports it open
     * (build 1105: just after opening a new Midi it still reported the
     * Mini, so no list was laid in).
     */
    expectedPath?: string;
  } = {},
): Promise<string> {
  const notYet = 'Tap ACROSS or DOWN to show the clues.';
  if (
    opts.expectedPath &&
    !(await waitForNote(ctx, opts.expectedPath, 'switch'))
  ) {
    return notYet;
  }
  const w = await currentPuzzlePage(ctx);
  if (typeof w === 'string') {
    return w;
  }
  if (opts.expectedPath && w.path !== opts.expectedPath) {
    ctx.log.info(TAG, 'switch: another note was read; not laid in');
    return notYet;
  }
  if (!w.layout.cluePanel) {
    // An older Midi with every clue printed: nothing to switch.
    ctx.log.info(TAG, 'switch: this page shows every clue');
    return '';
  }
  // Version 2 pages (one build only) can't switch; writing clears the Down
  // pictures they may carry.
  const old = w.layout.cluePanel.version === 2;
  if (old) {
    to = 'across';
  }
  const label = to === 'down' ? 'Down' : 'Across';
  const dotSeen =
    opts.penAt && hasTicks(w)
      ? await waitForTapDot(ctx, w, opts.penAt, opts.waited ? 1 : TAP_DOT_TRIES)
      : true;
  const fresh = opts.fresh === true;
  let shown = await showList(ctx, w, to, fresh);
  if (shown.kind === 'read again') {
    // A read right after a note opens can show the note open before it
    // (build 1073: 8 tick strokes on a note just made).
    ctx.log.info(
      TAG,
      "switch: the tick strokes read weren't there to take in; reading again",
    );
    shown = await showList(ctx, w, to, fresh);
  }
  if (shown.kind === 'read again') {
    return `Couldn't take in your ticks, so the ${label} clues weren't shown. Try again.`;
  }
  if (shown.kind === 'stopped') {
    return shown.why;
  }
  if (
    !dotSeen &&
    opts.penAt &&
    written(shown.outcome) &&
    (await hasStrokeStartingAt(ctx, w, opts.penAt))
  ) {
    // The dot landed during the switch, and the screen kept the old list
    // (build 1070). Again: the dot out, then the list.
    ctx.log.info(TAG, "switch: the pen's dot landed during it; drawing again");
    // Everything is rewritten: the write is what redraws the screen.
    const again = await showList(ctx, w, to, fresh, false);
    if (again.kind === 'written') {
      shown = again;
    }
  }
  ctx.log.info(
    TAG,
    `switch to ${to}: ${shown.outcome}`,
    shown.ticked === undefined ? undefined : {ticked: shown.ticked},
  );
  if (old) {
    return "This Midi page was made by an earlier build and can't switch lists. Delete the note and open Today's Midi again.";
  }
  return written(shown.outcome) ? '' : `Couldn't show the ${label} clues.`;
}

const written = (o: MarksOutcome) => o === 'done' || o === 'unverified';

type Shown =
  | {kind: 'written'; outcome: MarksOutcome; ticked?: number}
  | {kind: 'stopped'; why: string}
  /** The tick strokes the read saw weren't there to take in. */
  | {kind: 'read again'};

/**
 * One go at showing a list: reads the page, takes in the owner's ticks and
 * removes pen-tap dots, then writes the list.
 *
 * After a pen tap, a write is redrawn on screen only once a stroke has been
 * removed (builds 1069 and 1073: the list written with the dot left on the
 * tab, and the screen didn't change; finger taps, with no dot, redraw). A
 * write that removes a stroke redraws only that stroke's patch (1066, 1068).
 * So the strokes go first, with the list on show left as it is (its ticks
 * now grey), and the new list goes in a second write that removes none.
 * Either write failing leaves a whole page. With `keepSame`, line marks
 * already on the page as wanted stay (the list's pictures are always
 * rewritten); without it everything is, to make the screen redraw.
 */
async function showList(
  ctx: ProbeContext,
  w: PuzzlePage,
  to: 'across' | 'down',
  fresh: boolean,
  keepSame = true,
): Promise<Shown> {
  const label = to === 'down' ? 'Down' : 'Across';
  const ticking = hasTicks(w) && !fresh;
  const found = fresh
    ? null
    : await scanMarks(ctx, tickTarget(w), {dots: true, ink: ticking});
  if (ticking && !found) {
    // Writing without knowing the ticks would forget them.
    return {
      kind: 'stopped',
      why: `Couldn't read the page, so the ${label} clues weren't shown. Try again.`,
    };
  }
  const state = await loadStateOrNull(ctx, w);
  const revealed = new Set([
    ...(state?.revealed ?? []),
    ...revealedFrom(w, found?.ours ?? []),
  ]);
  const from = shownList(w, found?.ours ?? []);
  // The owner's ticks in the list on show are taken in.
  const ticks = ticking && found ? ticksOnPage(w, found, from, true) : null;
  // The entry outlined stays with either list.
  const outlined = outlinedFrom(w.puzzle, w.layout, found?.ours ?? []);
  const marks = (list: 'across' | 'down') => () =>
    createPageMarks(
      ctx,
      w,
      marksFor(
        w.puzzle,
        w.layout,
        state?.lastCheck ?? null,
        revealed,
        list,
        ticks?.ticked,
        outlined,
      ),
      list,
    );
  const harvest = ticks?.harvest ?? [];
  if (found && harvest.length > 0) {
    const tidied = await writeMarks(ctx, tickTarget(w), marks(from), {
      onlyIfTapMarks: true,
      removeInk: harvest,
      keepSame,
    });
    ctx.log.info(
      TAG,
      `switch: took in ${harvest.length} tick strokes and the tap dots: ${tidied}`,
    );
    if (tidied === 'no tap marks') {
      return {kind: 'read again'};
    }
    if (tidied !== 'done') {
      // The ticks are still ink; showing the other list now would leave
      // them over it.
      return {
        kind: 'stopped',
        why: `Couldn't take in your ticks, so the ${label} clues weren't shown. Try again.`,
      };
    }
  } else if (found && found.dots > 0) {
    // Only the dots and our hairline (a batch can't be empty): a small,
    // quick write.
    const tidied = await writeMarks(
      ctx,
      hairlineTarget(w),
      () => createGeometry(ctx, w.page, anchorMark(w.layout.anchorZone)),
      {onlyIfTapMarks: true},
    );
    ctx.log.info(TAG, `switch: removed the tap dots: ${tidied}`);
  }
  // Only what changes with the list is written (the grid's marks stay); a
  // write that removes no stroke still redraws the page.
  const outcome = await writeMarks(ctx, miniTarget(w), marks(to), {
    verify: true,
    keepDots: true,
    keepSame,
  });
  return {kind: 'written', outcome, ticked: ticks?.ticked.size};
}

/** Only our white hairline: tidying tap dots leaves every other mark. */
function hairlineTarget(w: PuzzlePage): MarksTarget {
  const zone = outset(w.layout.anchorZone, 4);
  return {
    ...miniTarget(w),
    isOurs: i =>
      isOurMark(w, i) &&
      i.penColor === 0xfe &&
      i.bounds !== null &&
      containsRect(zone, i.bounds),
  };
}

/**
 * A pen tap's dot lands in the note some time after the pen lifts. If it
 * lands while the list is being switched, the screen redraws only the dot's
 * patch (build 1070: the two taps whose own dot wasn't there yet when the
 * page was read left a grey square and the old list). So a pen tap waits
 * for its dot, a stroke starting where the pen touched: up to TAP_DOT_TRIES
 * reads, back to back, for at most TAP_DOT_WAIT_MS. Only the newest strokes
 * are looked at. No timer: a JS timer doesn't run while the plugin's view is
 * closed (build 1073: a 150 ms wait took 75 s, until Puzzles was opened).
 */
export const TAP_DOT_TRIES = 15;
const TAP_DOT_WAIT_MS = 1500;
const TAP_DOT_NEAR_PX = 24;

async function waitForTapDot(
  ctx: ProbeContext,
  w: PuzzlePage,
  at: Point,
  tries: number,
  what = 'switch',
): Promise<boolean> {
  const t0 = ctx.now();
  let reads = 0;
  while (reads < tries) {
    reads++;
    if (await hasStrokeStartingAt(ctx, w, at)) {
      if (reads > 1) {
        ctx.log.info(
          TAG,
          `${what}: the pen's dot came after ${
            ctx.now() - t0
          } ms (${reads} reads)`,
        );
      }
      return true;
    }
    if (ctx.now() - t0 >= TAP_DOT_WAIT_MS) {
      break;
    }
  }
  ctx.log.info(
    TAG,
    `${what}: the pen's dot not seen after ${
      ctx.now() - t0
    } ms (${reads} reads)`,
  );
  return false;
}

async function hasStrokeStartingAt(
  ctx: ProbeContext,
  w: PuzzlePage,
  at: Point,
): Promise<boolean> {
  const r = await ctx.sdk.getElements(w.page, w.path);
  if (!r.ok) {
    return false;
  }
  try {
    const newest = r.value
      .filter(
        el =>
          el.type === ELEMENT_TYPE.stroke &&
          (el.layerNum === undefined || el.layerNum === 0) &&
          (el.numInPage ?? 0) >= 1,
      )
      .sort((a, b) => (b.numInPage ?? 0) - (a.numInPage ?? 0))
      .slice(0, 6);
    for (const el of newest) {
      try {
        const [p0] = (await el.stroke?.points?.getRange(0, 1)) ?? [];
        if (p0 && Math.hypot(p0.x - at.x, p0.y - at.y) <= TAP_DOT_NEAR_PX) {
          return true;
        }
      } catch {
        // Unreadable: not the dot.
      }
    }
    return false;
  } finally {
    ctx.sdk.recycle(r.value);
  }
}

/** A tap on a crossword page's number or clue, and the page it's on. */
export interface CrosswordTap {
  w: PuzzlePage;
  hit: CrosswordHit;
}

/**
 * What a dot-sized tap on a crossword's own page touched (a square's number
 * or a clue), or null: another page, or neither (a dot written in a
 * square). Reads no elements, so a stray dot costs little.
 */
export async function crosswordTapAt(
  ctx: ProbeContext,
  at: Point,
): Promise<CrosswordTap | null> {
  const w = await currentPuzzlePage(ctx);
  if (typeof w === 'string') {
    return null;
  }
  const hit = hitAt(w.puzzle, w.layout, at);
  return hit ? {w, hit} : null;
}

/**
 * A pen tap's dot by a number or clue is smaller than this both ways, and
 * within it of where the pen touched (a tap there strays 12 px at most).
 */
const SELECT_DOT_PX = 24;

/**
 * A tap on a number or clue (owner, build 1112): outlines the entry (a
 * number: every entry starting there; the same clue again: none) and
 * returns the clues to show for a number ('' for a clue). The pen's dot
 * goes first, then the outline in a write that removes no stroke, so the
 * page redraws (guide §12); the popup comes after both.
 */
export async function chooseEntry(
  ctx: ProbeContext,
  t: CrosswordTap,
  penAt?: Point,
): Promise<string> {
  const {w, hit} = t;
  ctx.log.info(TAG, `tap on ${describeHit(hit)}`);
  const popup = hit.kind === 'number' ? cluePopup(w.puzzle, hit.entries) : '';
  const dotSeen = penAt
    ? await waitForTapDot(ctx, w, penAt, TAP_DOT_TRIES, 'outline')
    : false;
  const found = await scanMarks(ctx, strayTarget(w), {dots: true});
  const state = found ? await loadStateOrNull(ctx, w) : null;
  if (!found || !state) {
    // Writing without them would drop the page's marks.
    ctx.log.warn(TAG, "outline: couldn't read the page or its state; left");
    return popup;
  }
  const shown = shownList(w, found.ours);
  const before = outlinedFrom(w.puzzle, w.layout, found.ours);
  const after = nextOutline(
    w.puzzle,
    hit,
    before,
    w.layout.cluePanel ? shown : undefined,
  );
  // The pen's dot goes, with the dots of taps let go while another ran
  // (owner, build 1115: ten were left on a Mini after quick clue taps).
  const strays = found.dots > 0 || (penAt !== undefined && dotSeen);
  let dotOut = strays ? await removeTapDot(ctx, w, penAt) : false;
  let outcome: MarksOutcome | 'unchanged' = 'unchanged';
  if (!sameEntries(before, after)) {
    const revealed = new Set([
      ...state.revealed,
      ...revealedFrom(w, found.ours),
    ]);
    const ticks = hasTicks(w) ? ticksOnPage(w, found, shown, false) : null;
    outcome = await writeMarks(
      ctx,
      lineTarget(w),
      () =>
        createGeometry(
          ctx,
          w.page,
          marksFor(
            w.puzzle,
            w.layout,
            state.lastCheck,
            revealed,
            shown,
            ticks?.ticked,
            after,
          ),
        ),
      {keepDots: true, keepSame: true},
    );
    if (outcome === 'done' && before.length > 0) {
      // Taking the old frame off redrew only part of the screen (owner,
      // build 1115: half of each frame showed): a write that removes
      // nothing redraws it all.
      await redrawPage(ctx, w);
    }
  } else if (dotOut) {
    outcome = await redrawPage(ctx, w);
  }
  if (penAt && !dotSeen && (await hasStrokeStartingAt(ctx, w, penAt))) {
    // The dot landed during the write: out with it, then redraw.
    ctx.log.info(TAG, "outline: the pen's dot landed during it");
    dotOut = await removeTapDot(ctx, w, penAt);
    if (dotOut) {
      await redrawPage(ctx, w);
    }
  }
  ctx.log.info(
    TAG,
    `outline: ${before.join(', ') || 'none'} → ${
      after.join(', ') || 'none'
    }: ${outcome}`,
    penAt ? {dotOut} : undefined,
  );
  return popup;
}

/** Our line marks only: the Midi's list and tab pictures stay as they are. */
function lineTarget(w: PuzzlePage): MarksTarget {
  return {...miniTarget(w), isOurs: i => isOurMark(w, i)};
}

/**
 * Where a tap's dot may be left: on a square's number or a clue's words.
 * A dot-sized mark there counts as a tap (FINAL-TEST-PLAN), so one left
 * behind is tidied with the next tap's.
 */
function tapSpots(w: PuzzlePage, at?: Point): Rect[] {
  const r = SELECT_DOT_PX;
  return [
    ...(at
      ? [{left: at.x - r, top: at.y - r, right: at.x + r, bottom: at.y + r}]
      : []),
    ...Object.values(w.layout.numberRects),
    ...Object.values(w.layout.clueRects),
  ];
}

/** Our line marks, and the tap dots on numbers and clues (not the buttons'). */
function strayTarget(w: PuzzlePage): MarksTarget {
  return {...miniTarget(w), buttons: tapSpots(w), dotPx: SELECT_DOT_PX};
}

/**
 * Takes a pen tap's dot by a number or clue off the page, with any dot
 * left on another number or clue (our hairline rewritten).
 */
async function removeTapDot(
  ctx: ProbeContext,
  w: PuzzlePage,
  at?: Point,
): Promise<boolean> {
  const target: MarksTarget = {
    ...hairlineTarget(w),
    buttons: tapSpots(w, at),
    dotPx: SELECT_DOT_PX,
  };
  const outcome = await writeMarks(
    ctx,
    target,
    () => createGeometry(ctx, w.page, anchorMark(w.layout.anchorZone)),
    {onlyIfTapMarks: true},
  );
  return outcome === 'done';
}

/** Rewrites our hairline: a write that removes no stroke redraws the page. */
async function redrawPage(
  ctx: ProbeContext,
  w: PuzzlePage,
): Promise<MarksOutcome> {
  return writeMarks(
    ctx,
    hairlineTarget(w),
    () => createGeometry(ctx, w.page, anchorMark(w.layout.anchorZone)),
    {keepDots: true},
  );
}

export interface ScanOptions {
  /** Find pen-tap marks on the buttons (they go into `nums`). */
  dots: boolean;
  /** Read the strokes that start in the target's ink zone. */
  ink?: boolean;
}

export interface PageMarks {
  /** Element numbers to delete: our marks and tap marks on the buttons. */
  nums: number[];
  /** Our marks only (no dots). */
  marks: number[];
  /** Every element number in the snapshot, sorted (to detect changes). */
  allNums: number[];
  /** Our marks, described (bounds, colours). */
  ours: ElementInfo[];
  dots: number;
  /** Strokes that start in the ink zone (with `ink`); not in `nums`. */
  ink: InkStroke[];
}

/** Mini squares that already carry a grey reveal triangle. */
function revealedFrom(w: PuzzlePage, ours: readonly ElementInfo[]): string[] {
  return Object.entries(w.layout.revealZones)
    .filter(([, z]) =>
      ours.some(
        i =>
          i.penColor === 0x9d &&
          i.bounds !== null &&
          i.bounds.left >= z.left - 4 &&
          i.bounds.right <= z.right + 4 &&
          i.bounds.top >= z.top - 4 &&
          i.bounds.bottom <= z.bottom + 4,
      ),
    )
    .map(([k]) => k);
}

/**
 * A pen tap on a printed button leaves a small stroke. The tap detector
 * accepts up to 50 px of movement, so marks under this size that lie wholly
 * inside a button are tap marks (M1.1: taps that moved 8-12 px left marks
 * over 15 px on REVEAL, which the old 15 px limit kept).
 */
export const TAP_MARK_PX = 60;

/** Strokes with more points than this are never tap marks (cheap check first). */
const TAP_MARK_MAX_POINTS = 400;

interface StrokeShape {
  bounds: Rect;
  points: number;
  first: Point;
}

/**
 * Bounds and point count of a stroke if it is short enough to be a tap mark
 * (the point count is checked before any points are read).
 */
async function strokeShape(
  el: ElementLike,
  zones: readonly Rect[],
  anyLengthIn?: Rect,
): Promise<StrokeShape | null> {
  const acc = el.stroke?.points;
  if (!acc || typeof acc.size !== 'function') {
    return null;
  }
  try {
    const n = await acc.size();
    const long = n > TAP_MARK_MAX_POINTS;
    if (!(n > 0) || (long && !anyLengthIn)) {
      return null;
    }
    // Strokes that don't start on a button or in the clue panel (nearly all
    // handwriting) are not read any further.
    const [p0] = await acc.getRange(0, 1);
    if (
      !p0 ||
      !zones.some(
        z =>
          p0.x >= z.left &&
          p0.x <= z.right &&
          p0.y >= z.top &&
          p0.y <= z.bottom,
      )
    ) {
      return null;
    }
    // A long stroke is read in full only where handwriting is wanted.
    if (long && !(anyLengthIn && contains(anyLengthIn, p0))) {
      return null;
    }
    const b = boundsOfPoints(await acc.getRange(0, n));
    return b ? {bounds: b, points: n, first: p0} : null;
  } catch {
    // A stroke we can't read is never treated as a tap mark.
    return null;
  }
}

/**
 * Finds our marks on the page, plus pen-tap marks inside the printed buttons
 * (owner's decision of 2026-11-28: tidy them) and, with `ink`, the strokes
 * that start in the target's ink zone (the owner's ticks; ticks.ts). Never
 * touches any other stroke; of strokes that start elsewhere only the first
 * point is read.
 */
export async function scanMarks(
  ctx: ProbeContext,
  t: MarksTarget,
  opts: ScanOptions = {dots: true},
): Promise<PageMarks | null> {
  const elRes = await ctx.sdk.getElements(t.page, t.path);
  if (!elRes.ok) {
    ctx.log.warn(TAG, `marks: getElements ${describe(elRes)}`);
    return null;
  }
  try {
    const candidates = elRes.value.filter(
      el =>
        el.type === ELEMENT_TYPE.geometry || el.type === ELEMENT_TYPE.picture,
    );
    const infos = await describeAll(candidates, 10);
    const ours = infos.filter(i => t.isOurs(i));
    const buttons = opts.dots ? t.buttons : [];
    const inkZone = opts.ink ? t.ink : undefined;
    const zones = inkZone ? [...buttons, inkZone] : buttons;
    const dots: number[] = [];
    const ink: InkStroke[] = [];
    const kept: string[] = [];
    for (const el of zones.length > 0 ? elRes.value : []) {
      if (
        el.type !== ELEMENT_TYPE.stroke ||
        (el.layerNum !== undefined && el.layerNum !== 0) ||
        (el.numInPage ?? 0) < 1
      ) {
        continue;
      }
      const shape = await strokeShape(
        el,
        zones,
        inkZone && t.inkAnyLength ? inkZone : undefined,
      );
      if (!shape) {
        continue;
      }
      if (inkZone && contains(inkZone, shape.first)) {
        ink.push({
          num: el.numInPage as number,
          bounds: shape.bounds,
          points: shape.points,
        });
        continue;
      }
      if (!buttons.some(z => containsRect(z, shape.bounds))) {
        continue;
      }
      const wPx = Math.round(shape.bounds.right - shape.bounds.left);
      const hPx = Math.round(shape.bounds.bottom - shape.bounds.top);
      const dotPx = t.dotPx ?? TAP_MARK_PX;
      if (wPx < dotPx && hPx < dotPx) {
        dots.push(el.numInPage as number);
      } else {
        kept.push(`${wPx}×${hPx} px/${shape.points} pts`);
      }
    }
    if (kept.length > 0) {
      // Sizes only: shows why a mark on a button was left alone.
      ctx.log.info(
        TAG,
        `marks: left ${kept.length} larger strokes on the buttons`,
        kept,
      );
    }
    return {
      nums: [...ours.map(i => i.numInPage as number), ...dots],
      marks: ours.map(i => i.numInPage as number),
      ours,
      dots: dots.length,
      ink,
      allNums: elRes.value
        .map(el => el.numInPage ?? 0)
        .filter(n => n >= 1)
        .sort((a, b) => a - b),
    };
  } finally {
    ctx.sdk.recycle(elRes.value);
  }
}

const sameNums = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((n, i) => n === b[i]);

/**
 * scanMarks, checked against a fresh element list so element numbers can't
 * have shifted (the owner writing or erasing during CHECK) before the batch
 * deletes by number. getElementNumList's numbering hasn't been measured on
 * the device, so: equal → go; differs → scan again; if the list is stable
 * but never matches the scan, it numbers differently: go without tidying
 * dots; if it keeps changing, give up and change nothing.
 */
async function scanStable(
  ctx: ProbeContext,
  w: MarksTarget,
  opts: ScanOptions = {dots: true},
): Promise<PageMarks | null> {
  const listNow = async () => {
    const r = await ctx.sdk.getElementNumList(w.path, w.page);
    return r.ok && Array.isArray(r.value)
      ? [...r.value].sort((a, b) => a - b)
      : null;
  };
  const first = await scanMarks(ctx, w, opts);
  if (!first) {
    return null;
  }
  const v1 = await listNow();
  if (v1 === null) {
    ctx.log.warn(TAG, 'marks: no element list; not tidying tap dots');
    return {...first, nums: first.marks, dots: 0, ink: []};
  }
  if (sameNums(v1, first.allNums)) {
    return first;
  }
  const second = await scanMarks(ctx, w, opts);
  const v2 = await listNow();
  if (!second || v2 === null) {
    return null;
  }
  if (sameNums(v2, second.allNums)) {
    return second;
  }
  if (sameNums(v1, v2)) {
    ctx.log.warn(
      TAG,
      "marks: the element list doesn't match getElements; not tidying tap dots",
      {
        list: v2.length,
        scanned: second.allNums.length,
      },
    );
    return {...second, nums: second.marks, dots: 0, ink: []};
  }
  ctx.log.warn(TAG, 'marks: the page kept changing; not touching it');
  return null;
}

/**
 * Replaces our marks with `marks` in one batch update, leaving those already
 * on the page as wanted. The new marks are created first; the old ones are
 * found right before the update, and only if the same note is still open.
 */
export async function replaceMarks(
  ctx: ProbeContext,
  w: PuzzlePage,
  marks: MarkSpec[],
  shown: 'across' | 'down' = 'across',
  removeInk: readonly InkStroke[] = [],
): Promise<boolean> {
  return (
    (await writeMarks(
      ctx,
      tickTarget(w),
      () => createPageMarks(ctx, w, marks, shown),
      {removeInk, keepSame: true},
    )) === 'done'
  );
}

/** Creates geometry elements (not yet on the page) for mark specs. */
export async function createGeometry(
  ctx: ProbeContext,
  page: number,
  marks: readonly MarkSpec[],
): Promise<ElementLike[]> {
  const created: ElementLike[] = [];
  for (const spec of marks) {
    const el = await ctx.sdk.createGeometryElement(spec, page);
    if (el.ok) {
      created.push(el.value);
    } else {
      ctx.log.warn(TAG, `createElement ${describe(el)}`);
    }
  }
  return created;
}

/** 'unverified': written, but a fresh read found fewer of our marks. */
/** A device message without file paths (a key picture's could hint at a letter). */
export function withoutPaths(text: string): string {
  return text.replace(/\/[^\s"']*\.png/gi, '<png>');
}

export type MarksOutcome = 'done' | 'failed' | 'no tap marks' | 'unverified';

/**
 * What a marks write removes and adds: our marks already on the page as
 * wanted are kept, each matched once; every other number in `nums` goes
 * and every other new mark is added. A geometry mark matches one of the
 * same kind (type, pen, colour, number of points) whose points are within
 * MARK_NEAR_PX and whose width agrees; a picture never matches (the note
 * reports it under another path). A batch write can't be a pure delete
 * (106), so when something goes and nothing new comes, one kept mark is
 * rewritten (our white hairline if there is one: rewriting it changes
 * nothing visible). `near`: kept marks whose points weren't exact;
 * `missBy`: for up to five new marks not kept that had marks of their
 * kind on the page, the nearest one's offset in pixels.
 */
export function marksDiff(
  ours: readonly ElementInfo[],
  nums: readonly number[],
  created: readonly ElementLike[],
): {
  remove: number[];
  add: ElementLike[];
  kept: number;
  near: number;
  missBy: number[];
} {
  const pool = new Map<string, ElementInfo[]>();
  for (const o of ours) {
    const kind = infoMarkKind(o);
    if (kind !== null && o.numInPage !== undefined) {
      pool.set(kind, [...(pool.get(kind) ?? []), o]);
    }
  }
  const keptNums: number[] = [];
  const keptEls: ElementLike[] = [];
  const add: ElementLike[] = [];
  const missBy: number[] = [];
  let near = 0;
  for (const el of created) {
    const kind = markKind(el);
    const list = kind === null ? undefined : pool.get(kind);
    const width = el.thickness ?? el.geometry?.penWidth;
    const pts = el.geometry?.points ?? [];
    let best = -1;
    let bestBy = Infinity;
    list?.forEach((o, j) => {
      const by = markOffset(pts, o.markPoints ?? []);
      if (by < bestBy && widthsAgree(o.thickness, width)) {
        best = j;
        bestBy = by;
      }
    });
    if (list && best >= 0 && bestBy <= MARK_NEAR_PX) {
      keptNums.push(list[best].numInPage as number);
      keptEls.push(el);
      list.splice(best, 1);
      if (bestBy > 0) {
        near++;
      }
    } else {
      add.push(el);
      if (best >= 0 && missBy.length < 5) {
        missBy.push(Math.round(bestBy));
      }
    }
  }
  const keep = new Set(keptNums);
  const remove = nums.filter(n => !keep.has(n));
  if (remove.length > 0 && add.length === 0 && keptEls.length > 0) {
    const j = Math.max(
      0,
      keptEls.findIndex(el => el.geometry?.penColor === 0xfe),
    );
    add.push(keptEls[j]);
    remove.push(keptNums[j]);
    keptNums.splice(j, 1);
  }
  return {remove, add, kept: keptNums.length, near, missBy};
}

/**
 * Replaces our marks on a page with new ones in one batch update (or an
 * insert when there are none yet). `create` makes the new elements first;
 * the old ones are found right before the update, only if the same note
 * and page are still open, and only if the page isn't changing.
 */
export async function writeMarks(
  ctx: ProbeContext,
  w: MarksTarget,
  create: () => Promise<ElementLike[]>,
  opts: {
    onlyIfTapMarks?: boolean;
    verify?: boolean;
    keepDots?: boolean;
    /** The owner's ticks to take off the page (strokes seen by an earlier read). */
    removeInk?: readonly InkStroke[];
    /**
     * Takes off every stroke in the target's ink zone this accepts, as the
     * write's own scan sees them (Wordle: the ink of guesses printed now).
     */
    removeInkWhere?: (s: InkStroke) => boolean;
    /**
     * Leave our marks that are already on the page as wanted (marksDiff).
     * Only geometry can match: the note reports pictures under other paths.
     */
    keepSame?: boolean;
    /**
     * Told how many strokes (tap dots and ink) a write that landed took
     * off: then only their patch of the screen was redrawn (SDK-NOTES).
     */
    onRemovedStrokes?: (n: number) => void;
  } = {},
): Promise<MarksOutcome> {
  let created: ElementLike[] = [];
  try {
    created = await create();
    if (created.length === 0) {
      return 'failed';
    }
    const removeInk = opts.removeInk ?? [];
    const where = opts.removeInkWhere;
    const scanned = await scanStable(ctx, w, {
      dots: !opts.keepDots,
      ink: removeInk.length > 0 || where !== undefined,
    });
    if (!scanned) {
      return 'failed';
    }
    // Only strokes the earlier read saw: one written since is left alone.
    const inkNums = scanned.ink
      .filter(s => removeInk.some(r => sameStroke(r, s)) || !!where?.(s))
      .map(s => s.num);
    // Every tick read earlier must go: one left as ink would be read again
    // and untick its clue (the caller reads the page again).
    const gone = removeInk.filter(
      r => !scanned.ink.some(s => sameStroke(r, s)),
    ).length;
    if (gone > 0) {
      ctx.log.info(
        TAG,
        `marks: ${gone} of ${removeInk.length} tick strokes read earlier weren't found; page left alone`,
      );
      return 'no tap marks';
    }
    const found = {...scanned, nums: [...scanned.nums, ...inkNums]};
    if (opts.onlyIfTapMarks && found.dots === 0 && inkNums.length === 0) {
      ctx.log.info(TAG, 'marks: no tap marks to tidy; page left alone');
      return 'no tap marks';
    }
    const path = await ctx.sdk.getCurrentFilePath();
    const page = await ctx.sdk.getCurrentPageNum();
    if (
      !path.ok ||
      path.value !== w.path ||
      !page.ok ||
      page.value !== w.page
    ) {
      ctx.log.warn(TAG, 'marks: the note or page changed; not touching it');
      return 'failed';
    }
    // With keepSame, marks already on the page as wanted stay and only the
    // rest are written (each added mark costs about 60 ms on the Manta).
    // Without it everything is rewritten, which also redraws the screen.
    const {remove, add, kept, near, missBy} = opts.keepSame
      ? marksDiff(found.ours, found.nums, created)
      : {
          remove: found.nums,
          add: created,
          kept: 0,
          near: 0,
          missBy: [] as number[],
        };
    if (near > 0 || missBy.length > 0) {
      // Pixels only: how far the page's marks were from ours.
      ctx.log.info(TAG, 'marks: matched by position', {near, missBy});
    }
    if (remove.length === 0 && add.length === 0) {
      ctx.log.info(TAG, `marks: unchanged (${kept} kept)`);
      return 'done';
    }
    const res =
      remove.length > 0
        ? await ctx.sdk.batchUpdatePageElements(remove, add, w.page)
        : await ctx.sdk.insertPageElements(add, w.page);
    ctx.log.info(
      TAG,
      `marks: removed ${remove.length} (${found.dots} tap dots${
        inkNums.length > 0
          ? `, ${inkNums.length} ${where ? 'ink' : 'tick'} strokes`
          : ''
      }), added ${add.length}${
        opts.keepSame ? `, kept ${kept}` : ''
      }: ${withoutPaths(describe(res))}`,
    );
    if (!res.ok) {
      return 'failed';
    }
    opts.onRemovedStrokes?.(found.dots + inkNums.length);
    if (opts.verify) {
      // Did they land? Read the page again and count our marks. A read
      // right after the write can come back short (M3.2 device log: 0 of
      // 12, all there at the next CHECK), so read up to three times.
      let landed = 0;
      for (let attempt = 1; attempt <= 3; attempt++) {
        const after = await scanMarks(ctx, w, {dots: false});
        landed = after?.marks.length ?? 0;
        ctx.log.info(
          TAG,
          `marks: ${landed} of ${created.length} found after (read ${attempt})`,
        );
        if (landed >= created.length) {
          break;
        }
      }
      if (landed < created.length) {
        return 'unverified';
      }
    }
    return 'done';
  } finally {
    ctx.sdk.recycle(created);
  }
}

async function loadState(ctx: ProbeContext, w: PuzzlePage) {
  try {
    return await ctx.store.load(w.puzzle.id, w.path);
  } catch (e) {
    ctx.log.warn(TAG, `state: load failed: ${String(e)}`);
    return emptyState(w.puzzle.id, w.path);
  }
}

/** The saved state, or null if it couldn't be loaded (then don't redraw marks from it). */
async function loadStateOrNull(
  ctx: ProbeContext,
  w: PuzzlePage,
): Promise<PuzzleState | null> {
  try {
    return await ctx.store.load(w.puzzle.id, w.path);
  } catch (e) {
    ctx.log.warn(TAG, `state: load failed: ${String(e)}`);
    return null;
  }
}

/** A fresh state for a new note (no checks or reveals yet). */
export async function resetState(
  ctx: ProbeContext,
  puzzleId: string,
  notePath: string,
): Promise<void> {
  await saveState(ctx, emptyState(puzzleId, notePath));
}

async function saveState(ctx: ProbeContext, state: PuzzleState) {
  try {
    await ctx.store.save(state);
  } catch (e) {
    ctx.log.warn(TAG, `state: save failed: ${String(e)}`);
  }
}

/** A message for when every recognition call failed (then nothing changes). */
export function recognitionFailedMessage(
  failures: Record<string, number>,
): string {
  if (failures['116']) {
    return 'Handwriting recognition needs Wi-Fi the first time it is used. Connect to Wi-Fi and tap CHECK again.';
  }
  const codes = Object.keys(failures).join(', ');
  return `Handwriting recognition failed (${codes}). Nothing was changed; try CHECK again.`;
}

export interface GridAsRead {
  /** One line per grid row: letters as read, ■ for black squares. */
  rows: string[];
  /** Squares whose Across and Down words read different letters. */
  twoWays: string[];
  /** Any ink at all? (Nothing to ask about on an empty grid.) */
  inked: boolean;
}

/**
 * The grid as read, for "Is this what you wrote?" (owner's choice: the
 * grid in the dialog, M3.5). Each square shows shownLetter (never the
 * answer); squares where the Across and Down words disagree are listed by
 * their two entries, e.g. "3A/2D: X across, Y down", since those are the
 * ones most likely misread.
 */
export function readGrid(
  p: GridPuzzle,
  readings: Record<string, CellReadings>,
): GridAsRead {
  const rows: string[] = [];
  const twoWays: string[] = [];
  let inked = false;
  const entryAt = (dir: 'across' | 'down', row: number, col: number) =>
    p.entries.find(
      e =>
        e.direction === dir &&
        e.cells.some(c => c.row === row && c.col === col),
    );
  for (let r = 0; r < p.height; r++) {
    const cells: string[] = [];
    for (let c = 0; c < p.width; c++) {
      if (p.blocks[r][c]) {
        cells.push('■');
        continue;
      }
      const reading = readings[cellKey({row: r, col: c})];
      // A printed letter isn't the owner's ink to confirm.
      inked ||= (reading?.hasInk ?? false) && !reading?.printed;
      cells.push(shownLetter(reading));
      const a = reading?.across;
      const d = reading?.down;
      if (isLetter(a) && isLetter(d) && a.toUpperCase() !== d.toUpperCase()) {
        const ea = entryAt('across', r, c);
        const ed = entryAt('down', r, c);
        twoWays.push(
          `${ea ? `${ea.number}A` : '?'}/${
            ed ? `${ed.number}D` : '?'
          }: ${a.toUpperCase()} across, ${d.toUpperCase()} down`,
        );
      }
    }
    rows.push(cells.join(' '));
  }
  return {rows, twoWays, inked};
}

/** The dialog's lines for a grid as read. */
export function gridPromptLines(g: GridAsRead): string[] {
  return g.twoWays.length > 0
    ? [...g.rows, '', 'Read two ways:', ...g.twoWays]
    : g.rows;
}

/** CHECK: read, judge, mark, remember. Returns the text for the dialog. */
export async function checkPuzzle(ctx: ProbeContext): Promise<string> {
  const w = await currentPuzzlePage(ctx);
  if (typeof w === 'string') {
    return w;
  }
  const read = await readSquares(ctx, w);
  if (typeof read === 'string') {
    return read;
  }
  const failed = Object.values(read.failures).reduce((a, b) => a + b, 0);
  if (read.calls > 0 && failed >= read.calls) {
    ctx.log.warn(TAG, 'every recognition call failed', read.failures);
    return recognitionFailedMessage(read.failures);
  }
  const state = await loadState(ctx, w);
  // Before anything is judged: the grid as read, if it changed since the
  // owner last confirmed it.
  const asRead = readGrid(w.puzzle, read.readings);
  const lines = gridPromptLines(asRead);
  const shown = lines.join('\n');
  if (asRead.inked && state.confirmed.grid !== shown) {
    const answer = await askToConfirm(ctx, lines);
    ctx.log.info(TAG, 'asked to confirm', {
      readTwoWays: asRead.twoWays.length,
      answer,
    });
    if (answer !== 'check') {
      return stoppedMessage(answer);
    }
    state.confirmed.grid = shown;
  }
  const result: CheckResult = judgePuzzle(
    w.puzzle,
    read.readings,
    ctx.date().getTime(),
  );
  const ticking = hasTicks(w);
  const onPage = await scanMarks(ctx, tickTarget(w), {
    dots: false,
    ink: ticking,
  });
  // A square counts as revealed by its grey triangle or its grey letter too
  // (an update empties the plugin's folder, and the saved state with it).
  const revealed = new Set([
    ...state.revealed,
    ...revealedFrom(w, onPage?.ours ?? []),
    ...read.greyLetters,
  ]);
  // A Midi keeps the list it shows, and takes in the owner's ticks.
  const onShow = shownList(w, onPage?.ours ?? []);
  const ticks = ticking && onPage ? ticksOnPage(w, onPage, onShow, true) : null;
  // Log statuses; letters only where they differ from the answer (the
  // owner's own wrong ink), never the answer itself.
  for (const [k, v] of Object.entries(result.cells)) {
    ctx.log.info(
      TAG,
      `square ${k}: ${v.status}${
        v.status === 'wrong' ? ` (read ${v.read})` : ''
      }`,
    );
  }
  // Wrong entries: the shape of the reading only. Its letters at right
  // squares would be answers; wrong squares' readings are logged above.
  for (const e of w.puzzle.entries) {
    if (result.entries[e.id] === 'wrong') {
      ctx.log.info(
        TAG,
        `${e.id} reading shape ${JSON.stringify(
          maskReading(read.entryText[e.id] ?? ''),
        )}`,
      );
    }
  }
  // Solved: the answer is printed and the ink goes (owner, 2026-12-09),
  // unless it's printed already.
  const toPrint = result.solved && read.printed < whiteCells(w.puzzle).length;
  // The entry outlined stays until it is right (owner, build 1115: "the
  // band stays even if the answer is correct").
  const marks = marksFor(
    w.puzzle,
    w.layout,
    result,
    revealed,
    onShow,
    ticks?.ticked,
    outlinedFrom(w.puzzle, w.layout, onPage?.ours ?? []).filter(
      id => result.entries[id] !== 'right',
    ),
  );
  // Without a read of the page, writing would forget the owner's ticks.
  let printed: MarksOutcome | 'not tried' | null = null;
  let marked: boolean;
  if (ticking && !ticks) {
    marked = false;
    printed = toPrint ? 'not tried' : null;
  } else if (toPrint) {
    printed = await printAnswer(
      ctx,
      w,
      marks,
      onShow,
      ticks?.harvest ?? [],
      revealed,
    );
    marked =
      printed === 'done' ||
      printed === 'unverified' ||
      // Not printed: the marks still go on, and the ink stays.
      (printed === 'failed' &&
        (await replaceMarks(ctx, w, marks, onShow, ticks?.harvest)));
  } else {
    marked = await replaceMarks(ctx, w, marks, onShow, ticks?.harvest);
  }
  state.revealed = [...revealed];
  state.lastCheck = result;
  state.checks += 1;
  if (result.solved && state.solvedAt === null) {
    state.solvedAt = result.at;
  }
  await saveState(ctx, state);
  const summary = checkSummary(w.puzzle, result, revealed);
  ctx.log.info(TAG, 'check done', {
    solved: result.solved,
    calls: read.calls,
    failures: read.failures,
    ms: read.ms,
    strokes: read.strokes,
    dots: read.dots,
    unassigned: read.unassigned,
    marked,
    ...(read.printed > 0 || printed
      ? {printed: {before: read.printed, now: printed}}
      : {}),
    ...(ticks
      ? {ticked: ticks.ticked.size, tickStrokes: ticks.harvest.length}
      : {}),
  });
  if (printed === 'done') {
    return `${summary}\nYour answers are now printed in the grid.`;
  }
  if (printed === 'unverified') {
    return `${summary}\n(Some printed letters may not have landed; tap CHECK again.)`;
  }
  if (printed !== null) {
    return `${summary}\n(Couldn't print the answers in the grid; your ink is still there. Tap CHECK again.)`;
  }
  return marked
    ? summary
    : `${summary}\n(Couldn't update the marks on the page.)`;
}

/** Why a page that isn't the expected note is left alone. */
function otherNote(w: PuzzlePage, expectedPath?: string): string | null {
  return expectedPath !== undefined && w.path !== expectedPath
    ? 'A different note is open now; its page was left alone.'
    : null;
}

/**
 * Records revealed squares and prints each one's letter in grey (owner,
 * 2026-12-09: "like the minute cryptic"), taking the owner's ink in those
 * squares off the page, and redraws the marks (the grey triangles stay).
 * A square that already holds a letter (grey, or black from a solved grid)
 * is left as it is. Returns a short message. With `expectedPath`, does
 * nothing unless that note is still open.
 */
export async function revealSquares(
  ctx: ProbeContext,
  keys: string[],
  expectedPath?: string,
): Promise<string> {
  const w = await currentPuzzlePage(ctx);
  if (typeof w === 'string') {
    return w;
  }
  const other = otherNote(w, expectedPath);
  if (other) {
    return other;
  }
  const state = await loadStateOrNull(ctx, w);
  if (!state) {
    // Redrawing from an empty state would wipe every tick and cross.
    return "Couldn't load this puzzle's saved state, so the marks weren't changed.";
  }
  state.revealed = [...new Set([...state.revealed, ...keys])];
  await saveState(ctx, state);
  // Our marks and letters as they are now: the letters by position.
  const base = miniTarget(w);
  const onPage = await scanMarks(
    ctx,
    {
      ...base,
      isOurs: i =>
        base.isOurs(i) || isPrintedLetter(w, i) || isRevealedLetter(w, i),
    },
    {dots: false},
  );
  if (!onPage) {
    return "Couldn't read the page, so the revealed squares weren't printed.";
  }
  const letters = lettersOnPage(w, onPage.ours);
  // A grey triangle or letter counts too (the saved state may be gone).
  const revealed = new Set([
    ...state.revealed,
    ...revealedFrom(w, onPage.ours),
    ...letters.grey,
  ]);
  const shown = shownList(w, onPage.ours);
  const ticks = hasTicks(w) ? ticksOnPage(w, onPage, shown, false) : null;
  // The revealed squares without a letter yet, in reading order.
  const toPrint = whiteCells(w.puzzle)
    .map(cellKey)
    .filter(
      k => revealed.has(k) && !letters.grey.has(k) && !letters.black.has(k),
    );
  const cells = toPrint.flatMap(k => {
    const [row, col] = k.split('-').map(Number);
    const r = w.layout.cellRects[row]?.[col];
    return r ? [r] : [];
  });
  // The ink in those squares goes in the same write: the strokes whose
  // middle is in one, as the write sees them.
  const target: MarksTarget =
    cells.length > 0
      ? {...tickTarget(w), ink: cells.reduce(union), inkAnyLength: true}
      : tickTarget(w);
  let removed = 0;
  const outcome = await writeMarks(
    ctx,
    target,
    async () => {
      const pics = await createLetters(ctx, w, toPrint, new Set(toPrint));
      if (pics === null) {
        return [];
      }
      const rest = await createPageMarks(
        ctx,
        w,
        marksFor(
          w.puzzle,
          w.layout,
          state.lastCheck,
          revealed,
          shown,
          ticks?.ticked,
          outlinedFrom(w.puzzle, w.layout, onPage.ours),
        ),
        shown,
      );
      if (rest.length === 0) {
        ctx.sdk.recycle(pics);
        return [];
      }
      return [...pics, ...rest];
    },
    {
      keepSame: true,
      ...(cells.length > 0 ? {removeInkWhere: centreIn(cells)} : {}),
      onRemovedStrokes: n => {
        removed = n;
      },
    },
  );
  const placed = outcome === 'done';
  if (placed && toPrint.length > 0 && removed > 0) {
    // A write that removes strokes redraws only their patch: the letters
    // show once a write that removes none redraws the page.
    const again = await writeMarks(
      ctx,
      hairlineTarget(w),
      () => createGeometry(ctx, w.page, anchorMark(w.layout.anchorZone)),
      {keepDots: true},
    );
    ctx.log.info(TAG, 'page redrawn', {after: 'reveal', again});
  }
  // Counts only: never which letters.
  ctx.log.info(TAG, `revealed ${keys.length} squares`, {
    total: revealed.size,
    printed: placed ? toPrint.length : 0,
    strokesRemoved: placed ? removed : 0,
    marked: outcome,
  });
  return !placed
    ? "Couldn't update the page."
    : toPrint.length > 0
    ? 'Revealed squares are printed in grey.'
    : 'Revealed squares are marked with a grey triangle.';
}

/**
 * After the reveal screen closes without a reveal: tidies the tap mark the
 * REVEAL tap left, if there is one. Leaves the page alone otherwise, and if
 * the saved state can't be loaded (redrawing from nothing would wipe the
 * ticks and crosses).
 */
export async function tidyTapMarks(
  ctx: ProbeContext,
  expectedPath?: string,
): Promise<string> {
  const w = await currentPuzzlePage(ctx);
  if (typeof w === 'string') {
    return w;
  }
  const other = otherNote(w, expectedPath);
  if (other) {
    return other;
  }
  const found = await scanMarks(ctx, miniTarget(w));
  if (!found || found.dots === 0) {
    return 'No tap marks to tidy.';
  }
  const state = await loadStateOrNull(ctx, w);
  if (!state) {
    return "Couldn't load this puzzle's saved state, so nothing was tidied.";
  }
  const revealed = new Set([...state.revealed, ...revealedFrom(w, found.ours)]);
  const shown = shownList(w, found.ours);
  const ticks = hasTicks(w) ? ticksOnPage(w, found, shown, false) : null;
  const outcome = await writeMarks(
    ctx,
    miniTarget(w),
    () =>
      createPageMarks(
        ctx,
        w,
        marksFor(
          w.puzzle,
          w.layout,
          state.lastCheck,
          revealed,
          shown,
          ticks?.ticked,
          outlinedFrom(w.puzzle, w.layout, found.ours),
        ),
        shown,
      ),
    {onlyIfTapMarks: true},
  );
  return outcome === 'done'
    ? 'Tidied the tap marks.'
    : outcome === 'no tap marks'
    ? 'No tap marks to tidy.'
    : "Couldn't tidy the tap marks.";
}

/** REVEAL on the page: open the Puzzles view on this puzzle's reveal screen. */
export async function openReveal(ctx: ProbeContext): Promise<void> {
  const w = await currentPuzzlePage(ctx);
  if (typeof w === 'string') {
    // Say why REVEAL did nothing (e.g. the puzzle couldn't be downloaded).
    ctx.log.warn(TAG, `reveal: ${w}`);
    await sayOverNote(ctx, w);
    return;
  }
  setRoute({
    screen: 'reveal',
    puzzleId: w.puzzle.id,
    notePath: w.path,
    nonce: ctx.now(),
  });
  const shown = await ctx.sdk.showPluginView();
  ctx.log.info(
    TAG,
    `reveal screen for ${w.puzzle.id}: showPluginView ${describe(shown)}`,
  );
}

/** Remembers revealed squares (before the marks are drawn). */
export async function recordReveal(
  ctx: ProbeContext,
  puzzleId: string,
  notePath: string,
  keys: string[],
): Promise<void> {
  const state = await ctx.store.load(puzzleId, notePath);
  state.revealed = [...new Set([...state.revealed, ...keys])];
  await ctx.store.save(state);
  ctx.log.info(TAG, `reveal recorded: ${keys.join(', ')}`, {
    total: state.revealed.length,
  });
}
