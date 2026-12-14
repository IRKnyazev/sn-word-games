/**
 * Reading a Mini or Midi ahead of CHECK (owner, 2026-12-09: "maybe a
 * background read should be done every x time period so that it is already
 * cached for check"). Build 1107: the first CHECK of a full Midi spent 38.9 s
 * in 77 recognition calls; a CHECK of ink already read took 1.1 s.
 *
 * No timer: a JS timer doesn't run while the plugin's view is closed (build
 * 1073), and the view is closed while the owner writes. Pen lifts do reach
 * the plugin (the motion listener that finds page-button taps). When the pen
 * lifts in a square that shares no entry with the square of the lift before,
 * the owner has moved on to another word: the page is read as CHECK reads
 * it, but only words with ink in every square and none through the square
 * now being written, and each reading is kept in memory (recognise/cache).
 * CHECK then reads only ink that changed since.
 *
 * A read gives way to everything else: a tap or a menu action stops it after
 * its current recognition call (ProbeState.quiet, about 0.6 s at most), and
 * none starts while one runs. Off a crossword note nothing is read or
 * logged; a note's name is never logged.
 */
import {ACTION, type MotionLike} from '../probes/tap';
import type {ProbeContext} from '../probes/context';
import {contains, type Point} from '../layout/geometry';
import {cellKey, type GridPuzzle} from '../model/grid';
import {
  currentPuzzlePage,
  isPuzzleNotePath,
  READ_STOPPED,
  readSquares,
  type PuzzlePage,
} from './mini';

const TAG = 'read-ahead';

/** Off a crossword, the open note is looked at no more often than this. */
export const LOOK_EVERY_MS = 30_000;

/** A finger's tool type (MotionEvent): a finger doesn't write. */
const FINGER = 1;

export interface ReadAhead {
  /** Every motion event (only pen lifts matter; cheap otherwise). */
  onMotion(ev: MotionLike): void;
  /** Resolves once nothing is being read or looked up (tests). */
  idle(): Promise<void>;
}

/** The entries through each square, by cell key. */
function entriesByCell(p: GridPuzzle): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const e of p.entries) {
    for (const c of e.cells) {
      const k = cellKey(c);
      out.set(k, [...(out.get(k) ?? []), e.id]);
    }
  }
  return out;
}

/** The white square under a point, if any. */
function cellAt(w: PuzzlePage, at: Point): string | null {
  const rows = w.layout.cellRects;
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[r].length; c++) {
      const rect = rows[r][c];
      if (rect && contains(rect, at)) {
        return cellKey({row: r, col: c});
      }
    }
  }
  return null;
}

export function createReadAhead(ctx: ProbeContext): ReadAhead {
  let page: PuzzlePage | null = null;
  let entries = new Map<string, string[]>();
  /** The square of the last pen lift in the grid: the word being written. */
  let lastCell: string | null = null;
  let lookedAt = -Infinity;
  let running: Promise<void> | null = null;
  /** The pen moved on again while a read ran: read once more after it. */
  let again = false;
  let stopped = false;

  const setPage = (w: PuzzlePage | null) => {
    if (w?.path !== page?.path || w?.page !== page?.page) {
      lastCell = null;
    }
    page = w;
    entries = w ? entriesByCell(w.puzzle) : new Map();
  };
  const busy = () =>
    ctx.state.isBusy(ctx.now()) || ctx.state.tapBusy(ctx.now());
  const shareEntry = (a: string, b: string) =>
    (entries.get(a) ?? []).some(id => (entries.get(b) ?? []).includes(id));

  /** The crossword page open now, or null; quiet off one (no names logged). */
  async function find(): Promise<PuzzlePage | null> {
    const path = await ctx.sdk.getCurrentFilePath();
    if (!path.ok || !isPuzzleNotePath(path.value)) {
      return null;
    }
    const w = await currentPuzzlePage(ctx);
    return typeof w === 'string' ? null : w;
  }

  async function read(): Promise<void> {
    do {
      again = false;
      const w = await find();
      setPage(w);
      if (!w) {
        return;
      }
      const t0 = ctx.now();
      const r = await readSquares(ctx, w, {
        stop: () => stopped || busy(),
        ahead: {writing: lastCell},
      });
      // Counts only.
      ctx.log.info(
        TAG,
        r === READ_STOPPED
          ? 'stopped: something else runs'
          : typeof r === 'string'
          ? 'page not read'
          : 'done',
        typeof r === 'string'
          ? {ms: ctx.now() - t0}
          : {calls: r.calls, ms: ctx.now() - t0},
      );
    } while (again && !stopped && !busy());
  }

  async function lookUp(): Promise<void> {
    setPage(await find());
  }

  function start(job: () => Promise<void>): void {
    stopped = false;
    const done: Promise<void> = Promise.resolve()
      .then(job)
      .catch(e =>
        ctx.log.warn(TAG, `failed: ${e instanceof Error ? e.name : 'error'}`),
      )
      .then(() => {
        running = null;
      });
    running = done;
    ctx.state.runInBackground(() => {
      stopped = true;
    }, done);
  }

  return {
    onMotion(ev) {
      if (ev.action !== ACTION.up || ev.toolType === FINGER) {
        return;
      }
      if (!page) {
        const now = ctx.now();
        if (running || busy() || now - lookedAt < LOOK_EVERY_MS) {
          return;
        }
        lookedAt = now;
        start(lookUp);
        return;
      }
      const cell = cellAt(page, {x: ev.x, y: ev.y});
      if (!cell) {
        return;
      }
      const movedOn =
        lastCell !== null && cell !== lastCell && !shareEntry(cell, lastCell);
      lastCell = cell;
      if (!movedOn) {
        return;
      }
      if (running) {
        again = true;
        return;
      }
      if (!busy()) {
        start(read);
      }
    },
    async idle() {
      while (running) {
        await running;
      }
    },
  };
}
