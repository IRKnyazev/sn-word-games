/**
 * Page-button tap detection from raw motion events (pure). A tap is a down
 * and an up inside the same zone that moved ≤ 50 px (Ink2Task's rule).
 * A "fine" zone (where the owner writes) takes only a dot: the pen never
 * strays more than FINE_TAP_MOVE from where it touched, moves included.
 */
import {contains, type Point} from '../layout/geometry';
import type {Zone} from '../layout/types';

export interface MotionLike {
  action: number;
  x: number;
  y: number;
  toolType?: number;
  pointerCount?: number;
}

export interface Tap {
  zone: Zone;
  tool: 'finger' | 'pen' | 'unknown';
  at: Point;
  moved: number;
}

export const ACTION = {down: 0, up: 1, move: 2, cancel: 3} as const;
export const MAX_TAP_MOVE = 50;
/**
 * How far a tap in a fine zone may stray, by tool: a pen tap moves up to
 * about 12 px (M1.1); a letter's stroke goes further, even an O that ends
 * where it began.
 */
export const FINE_TAP_MOVE = {pen: 12, finger: 24} as const;

const fineLimit = (toolType: number | undefined) =>
  toolName(toolType) === 'finger' ? FINE_TAP_MOVE.finger : FINE_TAP_MOVE.pen;

export function toolName(toolType: number | undefined): Tap['tool'] {
  return toolType === 1 ? 'finger' : toolType === 2 ? 'pen' : 'unknown';
}

export class TapDetector {
  private start: {
    zone: Zone;
    at: Point;
    /** A fine zone's tap: the farthest from `at` so far, and the limit. */
    fine?: {far: number; limit: number};
  } | null = null;

  constructor(private zones: Zone[], private fine: Zone[] = []) {}

  /** A tap in a fine zone is under way: its moves must be fed. */
  get tracking(): boolean {
    return this.start?.fine !== undefined;
  }

  setZones(zones: Zone[]): void {
    this.zones = zones;
    this.start = null;
  }

  zoneAt(p: Point): Zone | undefined {
    return this.zones.find(z => contains(z.rect, p));
  }

  /**
   * Feed every down/up/cancel, and the moves while `tracking`; returns a
   * Tap when one completes.
   */
  feed(ev: MotionLike): Tap | null {
    if ((ev.pointerCount ?? 1) > 1 || ev.action === ACTION.cancel) {
      this.start = null;
      return null;
    }
    const p = {x: ev.x, y: ev.y};
    if (ev.action === ACTION.down) {
      const zone = this.zoneAt(p);
      const fine = zone ? undefined : this.fine.find(z => contains(z.rect, p));
      this.start = zone
        ? {zone, at: p}
        : fine
        ? {zone: fine, at: p, fine: {far: 0, limit: fineLimit(ev.toolType)}}
        : null;
      return null;
    }
    if (ev.action === ACTION.move) {
      const f = this.start?.fine;
      if (this.start && f) {
        f.far = Math.max(
          f.far,
          Math.hypot(p.x - this.start.at.x, p.y - this.start.at.y),
        );
        if (f.far > f.limit) {
          // Writing, not a tap.
          this.start = null;
        }
      }
      return null;
    }
    if (ev.action !== ACTION.up || !this.start) {
      return null;
    }
    const {zone, at, fine} = this.start;
    this.start = null;
    const moved = Math.hypot(p.x - at.x, p.y - at.y);
    const limit = fine ? fine.limit : MAX_TAP_MOVE;
    if (!contains(zone.rect, p) || moved > limit) {
      return null;
    }
    return {zone, tool: toolName(ev.toolType), at: p, moved};
  }
}
