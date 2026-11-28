/**
 * Moving the plugin's private copies of strokes (the native element cache),
 * never the page: lay a Down entry out as a row so the recogniser reads it
 * as a word (P7, M1.2: rows 21/23 squares right, columns 16/23).
 *
 * setRange's end index is learnt on scratch strokes first; every write is
 * read back in full and can be undone exactly (or the caller is told it
 * can't, and must stop).
 */
import {emrMaxFor, emrRectToPx} from './frame';
import type {Point, Rect, Size} from '../layout/geometry';
import type {PointsAccessor, RecognPoint} from '../sdk/types';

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

/** How setRange's `end` argument counts: the last index, or one past it. */
export type EndIndex = 'inclusive' | 'exclusive';

const endFor = (count: number, mode: EndIndex) =>
  mode === 'inclusive' ? count - 1 : count;

export const message = (e: unknown) =>
  e instanceof Error ? e.message : String(e);

async function readAll<T>(acc: PointsAccessor<T>): Promise<T[]> {
  const n = await acc.size();
  return n > 0 ? acc.getRange(0, n) : [];
}

function equalAll<T>(
  a: readonly T[],
  b: readonly T[],
  same: (x: T, y: T) => boolean,
): boolean {
  return a.length === b.length && a.every((x, i) => same(x, b[i]));
}

/**
 * Learns how setRange's end index works on scratch lists (4 points, replace
 * the first 2), so it is never guessed on a copy of real ink. `fresh` gives
 * a new, empty list each time. Null if neither way replaces exactly 2.
 */
export async function calibrateSetRange<T>(
  fresh: () => Promise<PointsAccessor<T> | null>,
  sample: (i: number) => T,
  same: (a: T, b: T) => boolean,
): Promise<EndIndex | null> {
  try {
    for (const mode of ['inclusive', 'exclusive'] as const) {
      const acc = await fresh();
      if (!acc || !acc.add || !acc.setRange) {
        return null;
      }
      const base = [0, 1, 2, 3].map(sample);
      for (let i = 0; i < base.length; i++) {
        if (!(await acc.add(i, base[i]))) {
          return null;
        }
      }
      if (!equalAll(await readAll(acc), base, same)) {
        return null;
      }
      const repl = [10, 11].map(sample);
      const took = await acc.setRange(0, endFor(2, mode), repl);
      if (
        took &&
        equalAll(await readAll(acc), [repl[0], repl[1], base[2], base[3]], same)
      ) {
        return mode;
      }
    }
  } catch {
    // Treated as unknown.
  }
  return null;
}

export type MoveResult =
  | {ok: true; restore: () => Promise<void>}
  | {ok: false; why: string; fatal: boolean};

/**
 * Replaces every point of a private element copy with `f(point)` and reads
 * them all back. If that didn't take, or anything threw after the write,
 * the originals are put back and checked; `fatal` means they couldn't be.
 * `restore` puts the originals back and throws unless they read back
 * exactly.
 */
export async function movePoints<T>(
  acc: PointsAccessor<T> | undefined,
  f: (p: T) => T,
  same: (a: T, b: T) => boolean,
  mode: EndIndex,
): Promise<MoveResult> {
  if (!acc || typeof acc.setRange !== 'function') {
    return {ok: false, why: 'no setRange', fatal: false};
  }
  const setRange = acc.setRange.bind(acc);
  let n: number;
  let orig: T[];
  try {
    n = await acc.size();
    if (!(n > 0)) {
      return {ok: false, why: 'no points', fatal: false};
    }
    orig = await acc.getRange(0, n);
    if (orig.length !== n) {
      return {ok: false, why: 'could not read the points', fatal: false};
    }
  } catch (e) {
    return {ok: false, why: message(e), fatal: false};
  }
  const isOrig = async () =>
    (await acc.size()) === n && equalAll(await acc.getRange(0, n), orig, same);
  const putBack = async (): Promise<boolean> => {
    try {
      if (await isOrig()) {
        return true;
      }
      return (await setRange(0, endFor(n, mode), orig)) && (await isOrig());
    } catch {
      return false;
    }
  };
  try {
    const moved = orig.map(f);
    const took = await setRange(0, endFor(n, mode), moved);
    if (
      took &&
      (await acc.size()) === n &&
      equalAll(await acc.getRange(0, n), moved, same)
    ) {
      return {
        ok: true,
        restore: async () => {
          if (!(await putBack())) {
            throw new Error("couldn't put the points back");
          }
        },
      };
    }
    return (await putBack())
      ? {ok: false, why: 'setRange did not take', fatal: false}
      : {
          ok: false,
          why: "setRange did not take and the points couldn't be put back",
          fatal: true,
        };
  } catch (e) {
    return (await putBack())
      ? {ok: false, why: message(e), fatal: false}
      : {
          ok: false,
          why: `${message(e)}; the points couldn't be put back`,
          fatal: true,
        };
  }
}

export const samePoint = (a: Point, b: Point) =>
  Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;
export const sameRecogn = (a: RecognPoint, b: RecognPoint) =>
  Math.abs(a.X - b.X) < 0.5 && Math.abs(a.Y - b.Y) < 0.5;
