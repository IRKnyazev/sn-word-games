import {
  inkTicks,
  MAX_REMEMBERED_NUMBER,
  nextTicked,
  sameStroke,
  TICK_MEMORY_ZONE,
  tickMemoryMarks,
  ticksFromMemory,
  type InkStroke,
} from '../../src/games/ticks';
import {
  boundsOfPoints,
  containsRect,
  type Rect,
} from '../../src/layout/geometry';
import {buildGridPuzzle} from '../../src/model/grid';
import {parseMiniFeed} from '../../src/nyt/mini';
import {feedFrom} from '../helpers/feed';
import {MIDI_DEF} from '../helpers/midi';

const puzzle = buildGridPuzzle(
  parseMiniFeed(feedFrom(MIDI_DEF, '2026-11-29'), 'midi'),
);
const R = (left: number, top: number, w: number, h: number): Rect => ({
  left,
  top,
  right: left + w,
  bottom: top + h,
});
const stroke = (num: number, bounds: Rect, points = 12): InkStroke => ({
  num,
  bounds,
  points,
});

describe('the page remembers the ticks (margin hairlines)', () => {
  it('reads back exactly the clues it wrote, Across and Down apart', () => {
    const all = new Set(puzzle.entries.map(e => e.id));
    const some = new Set(
      puzzle.entries.filter((_, i) => i % 3 === 0).map(e => e.id),
    );
    for (const ticked of [all, some, new Set<string>()]) {
      const lines = tickMemoryMarks(puzzle, ticked);
      expect(lines).toHaveLength(ticked.size);
      const bounds = lines.map(l => boundsOfPoints(l.points)!);
      for (const b of bounds) {
        expect(containsRect(TICK_MEMORY_ZONE, b)).toBe(true);
      }
      expect(ticksFromMemory(puzzle, bounds)).toEqual(ticked);
    }
  });

  it('white, in the right margin, clear of everything printed (x > 1820)', () => {
    const lines = tickMemoryMarks(puzzle, new Set([puzzle.entries[0].id]));
    expect(lines[0].penColor).toBe(0xfe);
    expect(TICK_MEMORY_ZONE.left).toBeGreaterThan(1820);
    expect(TICK_MEMORY_ZONE.right).toBeLessThan(1920);
    expect(TICK_MEMORY_ZONE.bottom).toBeLessThan(2560);
    expect(MAX_REMEMBERED_NUMBER).toBeGreaterThanOrEqual(78);
  });

  it('ignores lines elsewhere and numbers the puzzle lacks', () => {
    expect(ticksFromMemory(puzzle, [R(24, 1620, 32, 1)])).toEqual(new Set());
    expect(ticksFromMemory(puzzle, [R(1868, 210 + 28 * 70, 12, 1)])).toEqual(
      new Set(),
    );
  });
});

describe('ink ticks', () => {
  const boxes = new Map<string, Rect>([
    ['1A', R(120, 1500, 36, 36)],
    ['5A', R(120, 1541, 36, 36)],
  ]);

  it('a small stroke goes to the nearest box, even overshooting it', () => {
    const t = stroke(1, R(124, 1490, 50, 40));
    const u = stroke(2, R(122, 1545, 30, 30));
    const hits = inkTicks(boxes, [t, u]);
    expect([...hits.keys()].sort()).toEqual(['1A', '5A']);
    expect(hits.get('1A')).toEqual([t]);
  });

  it('two strokes in one box are one tick', () => {
    const hits = inkTicks(boxes, [
      stroke(1, R(124, 1502, 30, 30)),
      stroke(2, R(126, 1504, 30, 30)),
    ]);
    expect([...hits.keys()]).toEqual(['1A']);
    expect(hits.get('1A')).toHaveLength(2);
  });

  it("a pen tap's dot alone is no tick; with a tick's stroke it goes too (owner, build 1115)", () => {
    const dot = stroke(1, R(130, 1510, 4, 3));
    expect(inkTicks(boxes, [dot]).size).toBe(0);
    const leg = stroke(2, R(124, 1502, 30, 30));
    expect(inkTicks(boxes, [dot, leg]).get('1A')).toEqual([dot, leg]);
  });

  it('leaves larger strokes and strokes away from the boxes', () => {
    expect(
      inkTicks(boxes, [
        stroke(1, R(120, 1500, 300, 30)),
        stroke(2, R(400, 1500, 30, 30)),
      ]).size,
    ).toBe(0);
  });
});

describe('what is ticked next', () => {
  const shown = new Set(['1A', '5A', '9A']);
  it('keeps the other list, drops erased ones, toggles inked ones', () => {
    const next = nextTicked({
      remembered: new Set(['1A', '5A', '2D']),
      shown,
      // 5A's grey tick was erased.
      marked: new Set(['1A']),
      inked: ['1A', '9A'],
    });
    expect([...next].sort()).toEqual(['2D', '9A']);
  });

  it("a box showing CHECK's mark keeps its tick", () => {
    expect(
      nextTicked({
        remembered: new Set(['1A']),
        shown,
        marked: new Set(['1A']),
        inked: [],
      }),
    ).toEqual(new Set(['1A']));
  });
});

it('a stroke seen again by another read is the same stroke', () => {
  const a = stroke(5, R(100, 100, 30, 30), 14);
  expect(sameStroke(a, {...a, num: 9, bounds: R(101, 99, 30, 31)})).toBe(true);
  expect(sameStroke(a, {...a, points: 15})).toBe(false);
  expect(sameStroke(a, {...a, bounds: R(110, 100, 30, 30)})).toBe(false);
});
