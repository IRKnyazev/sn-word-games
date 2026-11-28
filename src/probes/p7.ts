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
 * are changed, never the page:
 * - how setRange's end index works is first learnt on scratch strokes the
 *   plugin makes itself, so it is never guessed on a copy of real ink;
 * - every write is read back in full, and a copy that can't be put back
 *   exactly stops the run;
 * - every point is put back, the copies are freed, and the page is read
 *   again to confirm that no stroke moved, appeared or vanished.
 * Nothing is inserted, deleted or saved.
 *
 * Logs counts and masked shapes only, never letters.
 */
import {currentPuzzlePage, DOT_PX, type PuzzlePage} from '../app/mini';
import {assignStrokes, type StrokeBox} from '../ink/assign';
import {detectFrameFromMany} from '../ink/frame';
import {
  calibrateSetRange,
  message,
  movePoints,
  recognDelta,
  rowOffsets,
  samePoint,
  sameRecogn,
  type EndIndex,
} from '../ink/relayout';
import {
  boundsOfPoints,
  formatRect,
  type Point,
  type Rect,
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

export {
  calibrateSetRange,
  movePoints,
  recognDelta,
  rowOffsets,
} from '../ink/relayout';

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

/** Every stroke on the page (any layer), by element number, with its bounds. */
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

/** Compares two snapshots of the page's strokes. */
export function compareStrokes(
  before: ReadonlyMap<number, string>,
  after: ReadonlyMap<number, string>,
): {moved: number; vanished: number; appeared: number} {
  let moved = 0;
  let vanished = 0;
  for (const [num, b] of before) {
    if (!after.has(num)) {
      vanished++;
    } else if (after.get(num) !== b) {
      moved++;
    }
  }
  const appeared = [...after.keys()].filter(k => !before.has(k)).length;
  return {moved, vanished, appeared};
}

interface Run {
  ctx: ProbeContext;
  w: PuzzlePage;
  pointsMode: EndIndex;
  recognMode: EndIndex | null;
  /** Restores for the entry being read (run and cleared after each entry). */
  restores: (() => Promise<void>)[];
  /** Set when the run must stop; the reason is reported. */
  stop: string | null;
}

/** P7: reads each Down answer as a column and as a row. Returns a summary. */
export async function runDownAsRows(ctx: ProbeContext): Promise<string> {
  const w = await currentPuzzlePage(ctx);
  if (typeof w === 'string') {
    return w;
  }

  // Learn setRange on scratch strokes first.
  const scratch: ElementLike[] = [];
  const freshList =
    <T>(pick: (el: ElementLike) => PointsAccessor<T> | undefined) =>
    async (): Promise<PointsAccessor<T> | null> => {
      const r = await ctx.sdk.createStrokeElement(w.page);
      if (!r.ok) {
        ctx.log.warn(TAG, `scratch stroke ${describe(r)}`);
        return null;
      }
      scratch.push(r.value);
      return pick(r.value) ?? null;
    };
  let pointsMode: EndIndex | null;
  let recognMode: EndIndex | null;
  try {
    pointsMode = await calibrateSetRange<Point>(
      freshList(el => el.stroke?.points),
      i => ({x: 100 + i, y: 200 + i}),
      samePoint,
    );
    recognMode = await calibrateSetRange<RecognPoint>(
      freshList(el => el.stroke?.recognPoints),
      i => ({X: 100 + i, Y: 200 + i, Flag: 0, timestamp: i}),
      sameRecogn,
    );
  } finally {
    ctx.sdk.recycle(scratch);
  }
  ctx.log.info(TAG, 'setRange on scratch strokes', {
    points: pointsMode ?? 'unknown',
    recognitionPoints: recognMode ?? 'unknown',
  });
  if (!pointsMode) {
    return "P7 couldn't learn how setRange works on a scratch stroke, so it stopped. Nothing on the page was touched.";
  }

  const res = await ctx.sdk.getElements(w.page, w.path);
  if (!res.ok) {
    return `Couldn't read the page: ${describe(res)}`;
  }
  const elements = res.value;
  const run: Run = {
    ctx,
    w,
    pointsMode,
    recognMode,
    restores: [],
    stop: null,
  };
  const totals: Record<Variant, number> = {
    column: 0,
    'row (points)': 0,
    'row (points + recognition points)': 0,
  };
  const tried: Record<Variant, number> = {...totals};
  let squares = 0;
  const recognFrames = new Set<string>();
  let before = new Map<number, string>();
  try {
    before = await strokeBounds(elements);
    const read = await readDowns(run, elements, recognFrames);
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
    // Safety net: anything not yet put back is put back before freeing.
    await restoreAll(run);
    ctx.sdk.recycle(elements);
  }

  // The page must be exactly as it was.
  const again = await ctx.sdk.getElements(w.page, w.path);
  let pageNote: string;
  if (again.ok) {
    try {
      const c = compareStrokes(before, await strokeBounds(again.value));
      const changed = c.moved + c.vanished + c.appeared;
      pageNote =
        changed === 0
          ? `Page unchanged (${before.size} strokes compared).`
          : `WARNING: the page changed: ${c.moved} strokes moved, ${c.vanished} vanished, ${c.appeared} appeared.`;
      if (changed === 0) {
        ctx.log.info(TAG, pageNote);
      } else {
        ctx.log.warn(TAG, pageNote);
      }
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
    `setRange end index: ${pointsMode}; recognition points: ${
      recognFrames.size > 0 ? [...recognFrames].join(', ') : 'none moved'
    }`,
    ...(run.stop ? [`Stopped early: ${run.stop}`] : []),
    pageNote,
  ];
  ctx.log.info(TAG, 'summary', lines);
  return lines.join('\n');
}

/** Puts back every moved copy; a copy that can't be put back stops the run. */
async function restoreAll(run: Run): Promise<void> {
  while (run.restores.length > 0) {
    try {
      await run.restores.pop()!();
    } catch (e) {
      run.ctx.log.warn(TAG, `restore failed: ${message(e)}`);
      run.stop ??= `a stroke copy couldn't be put back (${message(e)})`;
    }
  }
}

interface EntryRead {
  id: string;
  answerLength: number;
  scores: Partial<Record<Variant, Score>>;
}

async function readDowns(
  run: Run,
  elements: readonly ElementLike[],
  recognFrames: Set<string>,
): Promise<EntryRead[] | string> {
  const {ctx, w} = run;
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
      // A call that failed or timed out may still be reading the copies:
      // stop rather than keep changing them.
      ctx.log.warn(TAG, `recognise ${describe(r)}`);
      run.stop ??= `recognition failed (${describe(r)})`;
      return null;
    }
    return recognisedText(r.value);
  };

  const out: EntryRead[] = [];
  for (const e of w.puzzle.entries.filter(x => x.direction === 'down')) {
    if (run.stop) {
      break;
    }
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
    const strokes = all.length;
    const scores: Partial<Record<Variant, Score>> = {};
    const score = (v: Variant, text: string | null) => {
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
    const whyNot = new Set<string>();

    // 1. As written.
    score('column', await recognise(all));
    const offs = rowOffsets(
      keys.map(k => rectOf.get(k) as Rect),
      w.size.width,
    );

    // 2. Sample points moved into a row.
    let movedPts = 0;
    for (let i = 0; i < parts.length && !run.stop; i++) {
      const d = offs[i];
      for (const {el} of parts[i]) {
        const m = await movePoints<Point>(
          el.stroke?.points,
          p => ({x: p.x + d.dx, y: p.y + d.dy}),
          samePoint,
          run.pointsMode,
        );
        if (m.ok) {
          movedPts++;
          run.restores.push(m.restore);
        } else {
          whyNot.add(`points: ${m.why}`);
          if (m.fatal) {
            run.stop = `a stroke copy couldn't be put back (${m.why})`;
            break;
          }
        }
      }
    }
    if (!run.stop && movedPts > 0) {
      score('row (points)', await recognise(all));
    }

    // 3. Recognition points moved too (frame found from the original bounds).
    let movedRecogn = 0;
    const recognMode = run.recognMode;
    for (let i = 0; i < parts.length && !run.stop && recognMode; i++) {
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
          recognMode,
        );
        if (r.ok) {
          movedRecogn++;
          recognFrames.add(delta.frame);
          run.restores.push(r.restore);
        } else {
          whyNot.add(`recognition points: ${r.why}`);
          if (r.fatal) {
            run.stop = `a stroke copy couldn't be put back (${r.why})`;
            break;
          }
        }
      }
    }
    if (!recognMode) {
      whyNot.add('recognition points: setRange unknown on scratch');
    }
    if (!run.stop && movedRecogn > 0) {
      score('row (points + recognition points)', await recognise(all));
    }
    ctx.log.info(
      TAG,
      `${e.id}: moved points of ${movedPts}/${strokes} strokes, recognition points of ${movedRecogn}/${strokes}`,
      whyNot.size > 0 ? [...whyNot] : undefined,
    );

    // Put this entry's strokes back before the next one.
    await restoreAll(run);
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
