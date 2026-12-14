/**
 * Mini rules: judge every square and entry from the readings, describe the
 * result for the owner, and lay out the feedback marks. Pure.
 */
import {containsRect, outset, type Rect} from '../layout/geometry';
import type {ClueLine, MiniLayout} from '../layout/mini';
import {cellKey, whiteCells, type Entry, type GridPuzzle} from '../model/grid';
import {
  judgeCell,
  type CellReadings,
  type CellVerdict,
} from '../recognise/entries';
import type {GeometrySpec} from '../sdk/types';
import {
  clueStrikes,
  strikeZone,
  TICK_MEMORY_ZONE,
  tickMemoryMarks,
} from './ticks';

export type EntryStatus = 'right' | 'wrong' | 'incomplete';

export interface CheckResult {
  at: number;
  cells: Record<string, CellVerdict>;
  entries: Record<string, EntryStatus>;
  /** What was read for each entry: letters, '·' for empty, '?' for unread. */
  readings: Record<string, string>;
  solved: boolean;
}

export function judgePuzzle(
  p: GridPuzzle,
  readings: Readonly<Record<string, CellReadings>>,
  at: number,
): CheckResult {
  const cells: Record<string, CellVerdict> = {};
  for (const c of whiteCells(p)) {
    const key = cellKey(c);
    cells[key] = judgeCell(
      readings[key] ?? {hasInk: false},
      p.solution[c.row][c.col],
    );
  }
  const entries: Record<string, EntryStatus> = {};
  const shown: Record<string, string> = {};
  for (const e of p.entries) {
    const verdicts = e.cells.map(c => cells[cellKey(c)]);
    entries[e.id] = verdicts.some(v => v.status === 'wrong')
      ? 'wrong'
      : verdicts.every(v => v.status === 'right')
      ? 'right'
      : 'incomplete';
    shown[e.id] = verdicts
      .map(v =>
        v.status === 'empty' ? '·' : v.status === 'unread' ? '?' : v.read,
      )
      .join('');
  }
  const solved = Object.values(cells).every(v => v.status === 'right');
  return {at, cells, entries, readings: shown, solved};
}

/** The dialog text after CHECK. */
export function checkSummary(
  p: GridPuzzle,
  r: CheckResult,
  revealed: ReadonlySet<string>,
): string {
  const lines: string[] = [];
  const reveals = revealed.size;
  if (r.solved) {
    lines.push(
      `Solved! Every square is right${
        reveals > 0 ? ` (${reveals} revealed)` : ''
      }.`,
    );
    return lines.join('\n');
  }
  const total = p.entries.length;
  const right = p.entries.filter(e => r.entries[e.id] === 'right').length;
  lines.push(`${right} of ${total} entries right.`);
  const wrong = p.entries.filter(e => r.entries[e.id] === 'wrong');
  if (wrong.length > 0) {
    lines.push(
      `Wrong: ${wrong
        .map(e => `${e.id} read ${r.readings[e.id]}`)
        .join(' · ')}`,
    );
  }
  const unread = Object.entries(r.cells).filter(
    ([, v]) => v.status === 'unread',
  );
  if (unread.length > 0) {
    const where = unread
      .slice(0, 4)
      .map(([k]) => {
        const [row, col] = k.split('-').map(Number);
        return `row ${row + 1} col ${col + 1}`;
      })
      .join(', ');
    const more = unread.length > 4 ? ', …' : '';
    const them = unread.length === 1 ? 'it' : 'them';
    lines.push(`Couldn't read: ${where}${more}. Try writing ${them} again.`);
  }
  const empty = Object.values(r.cells).filter(v => v.status === 'empty').length;
  if (empty > 0) {
    lines.push(`${empty} empty square${empty === 1 ? '' : 's'}.`);
  }
  return lines.join('\n');
}

const INK = {penColor: 0x00, penType: 10, penWidth: 400} as const;
const GREY = {penColor: 0x9d, penType: 10, penWidth: 400} as const;
/**
 * The chosen entry's frame: grey, 3 px (penWidth 100 per px squared; owner,
 * build 1115: the 2 × 4 px band was too thick).
 */
const OUTLINE = {penColor: 0x9d, penType: 10, penWidth: 900} as const;

type LineStyle = typeof INK | typeof GREY | typeof OUTLINE;

function line(
  a: [number, number],
  b: [number, number],
  style: LineStyle,
): GeometrySpec {
  return {
    type: 'straightLine',
    points: [
      {x: a[0], y: a[1]},
      {x: b[0], y: b[1]},
    ],
    ...style,
  };
}

export function tickMarks(
  b: Rect,
  style: typeof INK | typeof GREY = INK,
): GeometrySpec[] {
  const w = b.right - b.left;
  const h = b.bottom - b.top;
  const p = (fx: number, fy: number): [number, number] => [
    Math.round(b.left + fx * w),
    Math.round(b.top + fy * h),
  ];
  return [
    line(p(0.18, 0.55), p(0.42, 0.8), style),
    line(p(0.42, 0.8), p(0.85, 0.2), style),
  ];
}

/**
 * The owner's tick, redrawn by the plugin as a grey line through the clue
 * (one per printed line; see ticks.ts).
 */
export function strikeMarks(lines: readonly Rect[]): GeometrySpec[] {
  return lines.map(r => line([r.left, r.top], [r.right, r.bottom], GREY));
}

export function crossMarks(b: Rect): GeometrySpec[] {
  const w = b.right - b.left;
  const h = b.bottom - b.top;
  const p = (fx: number, fy: number): [number, number] => [
    Math.round(b.left + fx * w),
    Math.round(b.top + fy * h),
  ];
  return [
    line(p(0.22, 0.22), p(0.78, 0.78), INK),
    line(p(0.78, 0.22), p(0.22, 0.78), INK),
  ];
}

/** A slash across the top-right corner of a wrong square. */
export function wrongMark(z: Rect): GeometrySpec[] {
  const w = z.right - z.left;
  return [
    line(
      [z.left + Math.round(w * 0.15), z.top + Math.round(w * 0.15)],
      [z.right - Math.round(w * 0.15), z.bottom - Math.round(w * 0.15)],
      INK,
    ),
  ];
}

/** A grey triangle in the bottom-right corner of a revealed square. */
export function revealMark(z: Rect): GeometrySpec[] {
  const w = z.right - z.left;
  const m = Math.round(w * 0.15);
  const a: [number, number] = [z.right - m, z.top + m];
  const b: [number, number] = [z.right - m, z.bottom - m];
  const c: [number, number] = [z.left + m, z.bottom - m];
  return [line(a, b, GREY), line(b, c, GREY), line(c, a, GREY)];
}

/** White hairline: keeps a batch update non-empty (an empty insert list is refused). */
export function anchorMark(z: Rect): GeometrySpec[] {
  const y = Math.round((z.top + z.bottom) / 2);
  return [
    {
      type: 'straightLine',
      points: [
        {x: z.left + 4, y},
        {x: z.right - 4, y},
      ],
      penColor: 0xfe,
      penType: 10,
      penWidth: 100,
    },
  ];
}

/**
 * The chosen entry's squares, outlined (owner, build 1112: "have the grid
 * get shaded for a selected clue"): one grey 3 px line a side just inside
 * the run's border, clear of the printed numbers (5 px in on a Midi, 7 on
 * a Mini). A frame, not a fill: a fill would cover the ink.
 */
export function outlineMarks(run: Rect): GeometrySpec[] {
  const cell = Math.min(run.right - run.left, run.bottom - run.top);
  const d = cell >= 200 ? 7 : 5;
  const l = run.left + d;
  const t = run.top + d;
  const r = run.right - d;
  const b = run.bottom - d;
  return [
    line([l, t], [r, t], OUTLINE),
    line([r, t], [r, b], OUTLINE),
    line([r, b], [l, b], OUTLINE),
    line([l, b], [l, t], OUTLINE),
  ];
}

/** How near a mark read back must be to count as one we drew (MARK_NEAR_PX). */
const OUTLINE_NEAR_PX = 2;

/**
 * The entries outlined on the page: at least three sides of their frame
 * found among our grey marks, a line's ends either way round. The eraser
 * takes plugin lines off the page (owner, build 1115), so a frame with one
 * side erased still counts, and the next write puts that side back.
 */
export function outlinedFrom(
  p: GridPuzzle,
  layout: MiniLayout,
  marks: readonly {
    penColor?: number;
    markPoints?: readonly {x: number; y: number}[];
  }[],
): string[] {
  const greys = marks.flatMap(m =>
    m.penColor === OUTLINE.penColor && m.markPoints?.length === 2
      ? [m.markPoints]
      : [],
  );
  const near = (a: {x: number; y: number}, b: {x: number; y: number}) =>
    Math.abs(a.x - b.x) <= OUTLINE_NEAR_PX &&
    Math.abs(a.y - b.y) <= OUTLINE_NEAR_PX;
  const found = (spec: GeometrySpec) => {
    const [a, b] = spec.points;
    return greys.some(
      ([c, d]) => (near(a, c) && near(b, d)) || (near(a, d) && near(b, c)),
    );
  };
  return p.entries
    .filter(e => {
      const run = layout.entryRects[e.id];
      return run !== undefined && outlineMarks(run).filter(found).length >= 3;
    })
    .map(e => e.id);
}

/** Every mark for the current state: check result (if any) and revealed squares. */
export function marksFor(
  p: GridPuzzle,
  layout: MiniLayout,
  result: CheckResult | null,
  revealed: ReadonlySet<string>,
  /** On a Midi with one list at a time: the list on show. */
  shown?: 'across' | 'down',
  /** The owner's ticked clues (see ticks.ts and tickLinesOf). */
  ticked?: ReadonlySet<string>,
  /** The entries outlined (chosen by a tap on a number or clue). */
  outlined: readonly string[] = [],
): GeometrySpec[] {
  const out: GeometrySpec[] = [...anchorMark(layout.anchorZone)];
  // Under the other marks.
  for (const id of outlined) {
    const run = layout.entryRects[id];
    if (run) {
      out.push(...outlineMarks(run));
    }
  }
  const lines = tickLinesOf(layout);
  if (ticked && lines && (shown || !layout.cluePanel)) {
    out.push(...tickMemoryMarks(p, ticked));
    const strikes = clueStrikes(lines);
    for (const e of p.entries) {
      if (clueOnShow(layout, e, shown) && ticked.has(e.id) && strikes[e.id]) {
        out.push(...strikeMarks(strikes[e.id]));
      }
    }
  }
  if (result) {
    for (const e of p.entries) {
      const b = layout.clueBoxes[e.id];
      if (!b || (layout.cluePanel && shown && e.direction !== shown)) {
        continue;
      }
      if (result.entries[e.id] === 'right') {
        out.push(...tickMarks(b));
      } else if (result.entries[e.id] === 'wrong') {
        out.push(...crossMarks(b));
      }
    }
    for (const [key, v] of Object.entries(result.cells)) {
      if (v.status === 'wrong' && layout.wrongZones[key]) {
        out.push(...wrongMark(layout.wrongZones[key]));
      }
    }
  }
  for (const key of revealed) {
    if (layout.revealZones[key]) {
      out.push(...revealMark(layout.revealZones[key]));
    }
  }
  return out;
}

/** A layout's mark zones, each outset by 4 px (worked out once per layout). */
const markZones = new WeakMap<MiniLayout, Rect[]>();

/** Is an element with these bounds one of our marks (inside a mark zone)? */
export function inMarkZone(layout: MiniLayout, bounds: Rect): boolean {
  let zones = markZones.get(layout);
  if (!zones) {
    zones = zonesOf(layout).map(z => outset(z, 4));
    markZones.set(layout, zones);
  }
  return zones.some(z => containsRect(z, bounds));
}

/**
 * Where the owner's ticks become lines through the clues (ticks.ts): each
 * clue's printed lines, on a Midi with one list at a time and on pages that
 * print every clue (the Mini, the first Midi pages). Null elsewhere.
 */
export function tickLinesOf(
  layout: MiniLayout,
): Readonly<Record<string, readonly ClueLine[]>> | null {
  const cp = layout.cluePanel;
  if (cp) {
    return cp.version === 3 ? cp.clueLines : null;
  }
  return layout.clueLines ?? null;
}

/** Is this clue printed now (on a Midi with one list at a time: shown)? */
export function clueOnShow(
  layout: MiniLayout,
  e: Entry,
  shown?: 'across' | 'down',
): boolean {
  return !layout.cluePanel || e.direction === shown;
}

function zonesOf(layout: MiniLayout): Rect[] {
  const lines = tickLinesOf(layout);
  return [
    layout.anchorZone,
    ...(lines
      ? [
          TICK_MEMORY_ZONE,
          ...Object.values(clueStrikes(lines)).flat().map(strikeZone),
        ]
      : []),
    ...Object.values(layout.clueBoxes),
    ...Object.values(layout.wrongZones),
    ...Object.values(layout.revealZones),
    // Each outline line's own thin band (not the whole squares).
    ...Object.values(layout.entryRects).flatMap(outlineMarks).map(lineBounds),
  ];
}

function lineBounds(g: GeometrySpec): Rect {
  const xs = g.points.map(q => q.x);
  const ys = g.points.map(q => q.y);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}
