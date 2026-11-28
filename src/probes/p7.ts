/**
 * P7 (experiment, M1.2): can a Down answer be read as a row?
 *
 * The recogniser reads a column of letters as one-letter lines
 * ("S\nT\nt\nT"), with no word context, and misreads more (M1.1: A as "t",
 * V as "r"). This reads each fully written Down answer three ways:
 *   1. as written (a column), as CHECK does;
 *   2. with the stroke points moved into a row;
 *   3. with the recognition points moved too (the recogniser may use them).
 *
 * Only the plugin's private copies of the strokes (the native element cache)
 * are changed, never the page: every point is put back, the copies are
 * freed, and the page is read again to confirm that no stroke moved. Nothing
 * is inserted, deleted or saved.
 *
 * Logs counts and masked shapes only, never letters.
 */
import {currentPuzzlePage, DOT_PX, type PuzzlePage} from '../app/mini';
import {assignStrokes, type StrokeBox} from '../ink/assign';
import {detectFrameFromMany, emrMaxFor, emrRectToPx} from '../ink/frame';
import {
  boundsOfPoints,
  formatRect,
  type Point,
  type Rect,
  type Size,
} from '../layout/geometry';
import {cellKey} from '../model/grid';
import {
  isLetter,
  letterTokens,
  mapEntryToCells,
  maskReading,
} from '../recognise/entries';
import {recognisedText} from '../recognise/text';
import {describe} from '../sdk/result';
import {
  ELEMENT_TYPE,
  type ElementLike,
  type PointsAccessor,
  type RecognPoint,
} from '../sdk/types';
import type {ProbeContext} from './context';
import {describeAll} from './elements';

const TAG = 'P7';

export interface Offset {
  dx: number;
  dy: number;
}

/**
 * Where each square of a Down entry (top to bottom) moves so the entry
 * reads as a row: the first square stays put, the others line up to its
 * right at the same pitch. The row is pulled left if it would run off the
 * page.
 */
export function rowOffsets(
  cells: readonly Rect[],
  pageWidth: number,
): Offset[] {
  if (cells.length === 0) {
    return [];
  }
  const n = cells.length;
  const pitch =
    n > 1
      ? (cells[n - 1].top - cells[0].top) / (n - 1)
      : cells[0].right - cells[0].left;
  const x0 = Math.max(0, Math.min(cells[0].left, pageWidth - n * pitch));
  return cells.map((c, i) => ({
    dx: x0 + i * pitch - c.left,
    dy: cells[0].top - c.top,
  }));
}

function near(a: Rect, b: Rect, tol: number): boolean {
  return (
    Math.abs(a.left - b.left) <= tol &&
    Math.abs(a.top - b.top) <= tol &&
    Math.abs(a.right - b.right) <= tol &&
    Math.abs(a.bottom - b.bottom) <= tol
  );
}

/**
 * The move to apply to a stroke's recognition points, given where they lie
 * relative to its sample points (page px). They may be page px too, or EMR
 * (rotated 90°, ~8.45× larger on a Manta); otherwise unknown (null).
 */
export function recognDelta(
  recog: Rect,
  strokePx: Rect,
  d: Offset,
  page: Size,
): {dX: number; dY: number; frame: 'px' | 'emr'} | null {
  const tol = Math.max(
    20,
    0.3 *
      Math.max(strokePx.right - strokePx.left, strokePx.bottom - strokePx.top),
  );
  if (near(recog, strokePx, tol)) {
    return {dX: d.dx, dY: d.dy, frame: 'px'};
  }
  const max = emrMaxFor(page);
  if (max && near(emrRectToPx(recog, page), strokePx, tol)) {
    // x_px = (W-1) - y_emr·(W-1)/maxY ; y_px = x_emr·(H-1)/maxX
    return {
      dX: (d.dy * max.maxX) / (page.height - 1),
      dY: (-d.dx * max.maxY) / (page.width - 1),
      frame: 'emr',
    };
  }
  return null;
}

type MoveResult =
  | {ok: true; end: 'inclusive' | 'exclusive'; restore: () => Promise<void>}
  | {ok: false; why: string};

/**
 * Replaces every point of a private element copy with `f(point)`, checks it
 * took, and returns how to put the originals back. setRange's end index is
 * unmeasured, so inclusive is tried first, then exclusive.
 */
export async function movePoints<T>(
  acc: PointsAccessor<T> | undefined,
  f: (p: T) => T,
  same: (a: T, b: T) => boolean,
): Promise<MoveResult> {
  if (!acc || typeof acc.setRange !== 'function') {
    return {ok: false, why: 'no setRange'};
  }
  const setRange = acc.setRange.bind(acc);
  try {
    const n = await acc.size();
    if (!(n > 0)) {
      return {ok: false, why: 'no points'};
    }
    const orig = await acc.getRange(0, n);
    if (orig.length !== n) {
      return {ok: false, why: 'could not read the points'};
    }
    const moved = orig.map(f);
    for (const end of [n - 1, n]) {
      if (!(await setRange(0, end, moved))) {
        continue;
      }
      const size = await acc.size();
      const check = await acc.getRange(0, n);
      if (
        size === n &&
        check.length === n &&
        same(check[0], moved[0]) &&
        same(check[n - 1], moved[n - 1])
      ) {
        return {
          ok: true,
          end: end === n - 1 ? 'inclusive' : 'exclusive',
          restore: async () => {
            if (!(await setRange(0, end, orig))) {
              throw new Error('setRange refused the original points');
            }
          },
        };
      }
    }
    // Neither took cleanly: put the originals back as best we can.
    await setRange(0, n - 1, orig).catch(() => false);
    return {ok: false, why: 'setRange did not take'};
  } catch (e) {
    return {ok: false, why: e instanceof Error ? e.message : String(e)};
  }
}

const samePoint = (a: Point, b: Point) =>
  Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;
const sameRecogn = (a: RecognPoint, b: RecognPoint) =>
  Math.abs(a.X - b.X) < 0.5 && Math.abs(a.Y - b.Y) < 0.5;

export interface Score {
  /** Lines in the reading (5 for a column of 5, 1 for a row). */
  lines: number;
  letters: number;
  mapped: boolean;
  /** Squares read as exactly their answer letter. */
  right: number;
  /** The reading with its letters hidden. */
  shape: string;
}

/** Scores a reading against the answer, keeping only counts and the shape. */
export function scoreReading(text: string, answer: string): Score {
  const tokens = letterTokens(text);
  const mapped = mapEntryToCells(
    tokens,
    [...answer].map(() => true),
    text,
  );
  const right = mapped
    ? mapped.filter(
        (t, i) => !!t && isLetter(t) && t.toUpperCase() === answer[i],
      ).length
    : 0;
  return {
    lines: text.trim() === '' ? 0 : text.trim().split('\n').length,
    letters: tokens.length,
    mapped: mapped !== null,
    right,
    shape: maskReading(text),
  };
}

const VARIANTS = [
  'column',
  'row (points)',
  'row (points + recognition points)',
] as const;
type Variant = (typeof VARIANTS)[number];

/** Strokes on the main layer, by page number, with their bounds. */
async function strokeBounds(
  elements: readonly ElementLike[],
): Promise<Map<number, string>> {
  const infos = await describeAll(elements);
  const out = new Map<number, string>();
  for (const i of infos) {
    if (i.type === ELEMENT_TYPE.stroke && (i.numInPage ?? 0) >= 1) {
      out.set(i.numInPage as number, i.bounds ? formatRect(i.bounds) : '-');
    }
  }
  return out;
}

/** P7: reads each Down answer as a column and as a row. Returns a summary. */
export async function runDownAsRows(ctx: ProbeContext): Promise<string> {
  const w = await currentPuzzlePage(ctx);
  if (typeof w === 'string') {
    return w;
  }
  const res = await ctx.sdk.getElements(w.page, w.path);
  if (!res.ok) {
    return `Couldn't read the page: ${describe(res)}`;
  }
  const elements = res.value;
  const restores: (() => Promise<void>)[] = [];
  const totals: Record<Variant, number> = {
    column: 0,
    'row (points)': 0,
    'row (points + recognition points)': 0,
  };
  const tried: Record<Variant, number> = {...totals};
  let squares = 0;
  const ends = new Set<string>();
  const recognFrames = new Set<string>();
  let before = new Map<number, string>();
  try {
    before = await strokeBounds(elements);
    const read = await readDowns(
      ctx,
      w,
      elements,
      restores,
      ends,
      recognFrames,
    );
    if (typeof read === 'string') {
      return read;
    }
    for (const r of read) {
      squares += r.answerLength;
      for (const v of VARIANTS) {
        const s = r.scores[v];
        if (s) {
          totals[v] += s.right;
          tried[v] += r.answerLength;
        }
      }
    }
  } finally {
    // Put every point back before freeing the copies.
    for (const restore of restores.reverse()) {
      await restore().catch(e =>
        ctx.log.warn(TAG, `restore failed: ${String(e)}`),
      );
    }
    ctx.sdk.recycle(elements);
  }

  // The page must be exactly as it was.
  const again = await ctx.sdk.getElements(w.page, w.path);
  let pageNote: string;
  if (again.ok) {
    try {
      const after = await strokeBounds(again.value);
      const moved = [...before.entries()].filter(
        ([num, b]) => after.has(num) && after.get(num) !== b,
      ).length;
      pageNote =
        moved === 0
          ? `Page unchanged (${before.size} strokes compared).`
          : `WARNING: ${moved} strokes on the page moved.`;
      (moved === 0 ? ctx.log.info : ctx.log.warn).call(ctx.log, TAG, pageNote);
    } finally {
      ctx.sdk.recycle(again.value);
    }
  } else {
    pageNote = `Couldn't re-read the page to compare (${describe(again)}).`;
    ctx.log.warn(TAG, pageNote);
  }

  const lines = [
    `Down answers read 3 ways (${squares} squares; squares read as their answer):`,
    ...VARIANTS.map(v =>
      tried[v] > 0 ? `${v}: ${totals[v]}/${tried[v]}` : `${v}: not tried`,
    ),
    `setRange end index: ${ends.size > 0 ? [...ends].join(', ') : 'unknown'}`,
    `recognition points: ${
      recognFrames.size > 0 ? [...recognFrames].join(', ') : 'none moved'
    }`,
    pageNote,
  ];
  ctx.log.info(TAG, 'summary', lines);
  return lines.join('\n');
}

interface EntryRead {
  id: string;
  answerLength: number;
  scores: Partial<Record<Variant, Score>>;
}

async function readDowns(
  ctx: ProbeContext,
  w: PuzzlePage,
  elements: readonly ElementLike[],
  restores: (() => Promise<void>)[],
  ends: Set<string>,
  recognFrames: Set<string>,
): Promise<EntryRead[] | string> {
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
  if (frame !== 'px') {
    return `P7 needs page-pixel points (got ${frame}); nothing was changed.`;
  }
  const boxes: StrokeBox[] = [];
  for (const i of strokeIdx) {
    const b = infos[i].bounds;
    if (b && (b.right - b.left >= DOT_PX || b.bottom - b.top >= DOT_PX)) {
      boxes.push({index: i, bounds: b});
    }
  }
  const assignment = assignStrokes(boxes, w.layout.page.cells);
  const rectOf = new Map(w.layout.page.cells.map(c => [c.id, c.rect]));

  const recognise = async (part: ElementLike[]): Promise<string | null> => {
    ctx.state.heartbeat(ctx.now());
    const r = await ctx.sdk.recognize(part, w.size);
    if (!r.ok) {
      ctx.log.warn(TAG, `recognise ${describe(r)}`);
      return null;
    }
    return recognisedText(r.value);
  };

  const out: EntryRead[] = [];
  for (const e of w.puzzle.entries.filter(x => x.direction === 'down')) {
    const keys = e.cells.map(cellKey);
    if (!keys.every(k => assignment.byCell.has(k))) {
      ctx.log.info(TAG, `${e.id}: skipped (not every square has ink)`);
      continue;
    }
    const answer = e.cells
      .map(c => w.puzzle.solution[c.row][c.col].toUpperCase())
      .join('');
    const parts = keys.map(k =>
      (assignment.byCell.get(k) ?? []).map(i => ({
        el: elements[i],
        info: infos[i],
      })),
    );
    const all = parts.flat().map(p => p.el);
    const scores: Partial<Record<Variant, Score>> = {};
    const log = (v: Variant, text: string | null) => {
      if (text === null) {
        return;
      }
      const s = scoreReading(text, answer);
      scores[v] = s;
      ctx.log.info(TAG, `${e.id} ${v}: ${s.right}/${answer.length} right`, {
        lines: s.lines,
        letters: s.letters,
        mapped: s.mapped,
        shape: s.shape,
      });
    };

    log('column', await recognise(all));

    const offs = rowOffsets(
      keys.map(k => rectOf.get(k) as Rect),
      w.size.width,
    );
    const strokes = parts.flat().length;
    const whyNot = new Set<string>();

    // 2. Sample points moved into a row.
    let movedPts = 0;
    for (let i = 0; i < parts.length; i++) {
      const d = offs[i];
      for (const {el} of parts[i]) {
        const m = await movePoints<Point>(
          el.stroke?.points,
          p => ({x: p.x + d.dx, y: p.y + d.dy}),
          samePoint,
        );
        if (m.ok) {
          movedPts++;
          ends.add(m.end);
          restores.push(m.restore);
        } else {
          whyNot.add(`points: ${m.why}`);
        }
      }
    }
    if (movedPts > 0) {
      log('row (points)', await recognise(all));
    }

    // 3. Recognition points moved too (frame found from the original bounds).
    let movedRecogn = 0;
    for (let i = 0; i < parts.length; i++) {
      const d = offs[i];
      for (const {el, info} of parts[i]) {
        const rp = await recognBounds(el.stroke?.recognPoints);
        if (!rp) {
          whyNot.add('recognition points: none');
          continue;
        }
        const delta = info.bounds
          ? recognDelta(rp, info.bounds, d, w.size)
          : null;
        if (!delta) {
          whyNot.add(`recognition points: frame unknown ${formatRect(rp)}`);
          continue;
        }
        const r = await movePoints<RecognPoint>(
          el.stroke?.recognPoints,
          q => ({...q, X: q.X + delta.dX, Y: q.Y + delta.dY}),
          sameRecogn,
        );
        if (r.ok) {
          movedRecogn++;
          recognFrames.add(delta.frame);
          restores.push(r.restore);
        } else {
          whyNot.add(`recognition points: ${r.why}`);
        }
      }
    }
    if (movedRecogn > 0) {
      log('row (points + recognition points)', await recognise(all));
    }
    ctx.log.info(
      TAG,
      `${e.id}: moved points of ${movedPts}/${strokes} strokes, recognition points of ${movedRecogn}/${strokes}`,
      whyNot.size > 0 ? [...whyNot] : undefined,
    );

    // Put this entry's strokes back before the next one.
    while (restores.length > 0) {
      await restores.pop()!().catch(err =>
        ctx.log.warn(TAG, `restore failed: ${String(err)}`),
      );
    }
    out.push({id: e.id, answerLength: answer.length, scores});
  }
  return out;
}

async function recognBounds(
  acc: PointsAccessor<RecognPoint> | undefined,
): Promise<Rect | null> {
  if (!acc || typeof acc.size !== 'function') {
    return null;
  }
  try {
    const n = await acc.size();
    if (!(n > 0)) {
      return null;
    }
    const pts = await acc.getRange(0, n);
    return boundsOfPoints(pts.map(p => ({x: p.X, y: p.Y})));
  } catch {
    return null;
  }
}
