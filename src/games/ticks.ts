/**
 * The owner's own ticks on a Midi with one list at a time (owner's choice,
 * 2026-12-07). The owner ticks clue boxes with the pen. A placed picture
 * can't cover ink, so when the list changes the ticks are taken off the
 * page: when the list is switched or CHECK runs, a small stroke in a box of
 * the list on show is a tick. The plugin removes it, remembers it, and draws
 * a grey tick whenever that list is on show. Ticking a grey tick again, or
 * erasing it, unticks the clue.
 *
 * The page itself remembers the ticks, as white hairlines in the right
 * margin: one per ticked clue, Across and Down in their own columns, placed
 * by clue number. Installing a new build empties the plugin's folder; the
 * page keeps them.
 */
import {containsRect, outset, type Point, type Rect} from '../layout/geometry';
import type {Direction, Entry, GridPuzzle} from '../model/grid';
import type {GeometrySpec} from '../sdk/types';

/** Where the hairlines go (nothing is printed right of x = 1820). */
const MEMORY = {
  x: {across: 1868, down: 1892} as Record<Direction, number>,
  len: 12,
  top: 210,
  step: 28,
};

/** Clue numbers up to this fit in the margin (a 15×15 grid has fewer). */
export const MAX_REMEMBERED_NUMBER = 80;

export const TICK_MEMORY_ZONE: Rect = {
  left: 1856,
  top: MEMORY.top - 16,
  right: 1916,
  bottom: MEMORY.top + MEMORY.step * (MAX_REMEMBERED_NUMBER - 1) + 16,
};

/** A stroke larger than this either way isn't a tick. */
export const TICK_MAX_PX = 120;
/** How far from its box a tick's centre may be (ticks overshoot). */
export const TICK_REACH_PX = 28;

function slot(e: Entry): Point {
  return {
    x: MEMORY.x[e.direction],
    y: MEMORY.top + MEMORY.step * (e.number - 1),
  };
}

/** One white hairline per ticked clue. */
export function tickMemoryMarks(
  p: GridPuzzle,
  ticked: ReadonlySet<string>,
): GeometrySpec[] {
  return p.entries
    .filter(e => ticked.has(e.id) && e.number <= MAX_REMEMBERED_NUMBER)
    .map(e => {
      const {x, y} = slot(e);
      return {
        type: 'straightLine',
        points: [
          {x, y},
          {x: x + MEMORY.len, y},
        ],
        penColor: 0xfe,
        penType: 10,
        penWidth: 100,
      };
    });
}

/** The ticked clues the hairlines (by their bounds) remember. */
export function ticksFromMemory(
  p: GridPuzzle,
  hairlines: readonly Rect[],
): Set<string> {
  const out = new Set<string>();
  for (const b of hairlines) {
    if (!containsRect(TICK_MEMORY_ZONE, b)) {
      continue;
    }
    const cx = (b.left + b.right) / 2;
    const cy = (b.top + b.bottom) / 2;
    const direction: Direction =
      cx < (MEMORY.x.across + MEMORY.x.down + MEMORY.len) / 2
        ? 'across'
        : 'down';
    const number = Math.round((cy - MEMORY.top) / MEMORY.step) + 1;
    const e = p.entries.find(
      x => x.direction === direction && x.number === number,
    );
    if (e) {
      out.add(e.id);
    }
  }
  return out;
}

export interface InkStroke {
  /** Element number on the page. */
  num: number;
  bounds: Rect;
  points: number;
}

const centre = (r: Rect): Point => ({
  x: (r.left + r.right) / 2,
  y: (r.top + r.bottom) / 2,
});

/**
 * The owner's ticks: small strokes whose centre is near a box of the list
 * on show, each given to the nearest box. Other strokes are left alone.
 */
export function inkTicks(
  boxes: ReadonlyMap<string, Rect>,
  ink: readonly InkStroke[],
): Map<string, InkStroke[]> {
  const out = new Map<string, InkStroke[]>();
  for (const s of ink) {
    const w = s.bounds.right - s.bounds.left;
    const h = s.bounds.bottom - s.bounds.top;
    if (w > TICK_MAX_PX || h > TICK_MAX_PX) {
      continue;
    }
    const c = centre(s.bounds);
    let best: string | null = null;
    let bestD = Infinity;
    for (const [id, b] of boxes) {
      const reach = outset(b, TICK_REACH_PX);
      if (
        c.x < reach.left ||
        c.x > reach.right ||
        c.y < reach.top ||
        c.y > reach.bottom
      ) {
        continue;
      }
      const bc = centre(b);
      const d = Math.hypot(c.x - bc.x, c.y - bc.y);
      if (d < bestD) {
        bestD = d;
        best = id;
      }
    }
    if (best !== null) {
      out.set(best, [...(out.get(best) ?? []), s]);
    }
  }
  return out;
}

/**
 * What's ticked now. Remembered clues of the list on show whose box lost
 * every mark of ours were erased by the owner (a box showing CHECK's tick or
 * cross has no grey tick and keeps its own). A new ink tick toggles a clue:
 * on, or off where it was already ticked.
 */
export function nextTicked(opts: {
  remembered: ReadonlySet<string>;
  /** Clues of the list on show. */
  shown: ReadonlySet<string>;
  /** Clues of the list on show whose box holds a mark of ours. */
  marked: ReadonlySet<string>;
  /** Clues with a new ink tick. */
  inked: Iterable<string>;
}): Set<string> {
  const out = new Set(
    [...opts.remembered].filter(
      id => !opts.shown.has(id) || opts.marked.has(id),
    ),
  );
  for (const id of opts.inked) {
    if (out.has(id)) {
      out.delete(id);
    } else {
      out.add(id);
    }
  }
  return out;
}

/** The same stroke, seen again by another read of the page. */
export function sameStroke(a: InkStroke, b: InkStroke): boolean {
  return (
    a.points === b.points &&
    Math.abs(a.bounds.left - b.bounds.left) <= 2 &&
    Math.abs(a.bounds.top - b.bounds.top) <= 2 &&
    Math.abs(a.bounds.right - b.bounds.right) <= 2 &&
    Math.abs(a.bounds.bottom - b.bounds.bottom) <= 2
  );
}
