import {miniLayout} from '../../src/layout/mini';
import {boxSize, MC_HINT_ZONE, mcLayout, wheelDots} from '../../src/layout/mc';
import {MANTA_PAGE} from '../../src/layout/probe';
import {cellKey} from '../../src/model/grid';
import {SAMPLE_MINI} from '../../src/puzzles/sample';

const PAGE = {
  date: '2026-11-27',
  clue: 'Invented clue about nothing',
  words: [3, 3],
  setter: 'Made-Up Setter',
  par: 2,
};

const overlaps = (
  a: {left: number; top: number; right: number; bottom: number},
  b: typeof a,
) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

describe('the Minute Cryptic page', () => {
  it('sizes the boxes to fit the answer', () => {
    expect(boxSize([6])).toEqual({cell: 170, gap: 85});
    expect(boxSize([3, 3])).toEqual({cell: 170, gap: 85});
    expect(boxSize([20])).toEqual({cell: 84, gap: 42});
    expect(boxSize([10, 10])).toEqual({cell: 81, gap: 41});
    expect(boxSize([40]).cell).toBe(70);
  });

  it('lays out one box per letter, a gap between words, centred', () => {
    const l = mcLayout(PAGE, 'Title');
    expect(l.boxes).toHaveLength(6);
    expect(l.page.cells.map(c => c.id)).toEqual(
      [0, 1, 2, 3, 4, 5].map(col => cellKey({row: 0, col})),
    );
    expect(l.page.cells.map(c => c.rect)).toEqual(l.boxes);
    const {cell, gap} = boxSize(PAGE.words);
    expect(l.boxes[1].left - l.boxes[0].right).toBe(0);
    expect(l.boxes[3].left - l.boxes[2].right).toBe(gap);
    expect(l.boxes[0].right - l.boxes[0].left).toBe(cell);
    const left = l.boxes[0].left;
    const right = MANTA_PAGE.width - l.boxes[5].right;
    expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
  });

  it('fits a 20-letter answer inside the margins', () => {
    for (const words of [[20], [10, 10], [5, 5, 5, 5]]) {
      const l = mcLayout({...PAGE, words}, 'Title');
      expect(l.boxes[0].left).toBeGreaterThanOrEqual(120);
      expect(l.boxes[l.boxes.length - 1].right).toBeLessThanOrEqual(1800);
    }
  });

  it('puts the verdict under the boxes and above the instructions', () => {
    const l = mcLayout(PAGE, 'Title');
    const boxesBottom = l.boxes[0].bottom;
    expect(l.verdict.top).toBeGreaterThan(boxesBottom);
    const notes = l.page.shapes.filter(
      s => s.kind === 'text' && s.text.startsWith('Write one letter'),
    );
    expect(notes).toHaveLength(1);
    const n = notes[0] as {at: {y: number}; size: number};
    expect(n.at.y - n.size).toBeGreaterThan(l.verdict.bottom);
    for (const b of l.boxes) {
      expect(overlaps(b, l.verdict)).toBe(false);
    }
  });

  it('keeps a long clue above the boxes', () => {
    const clue = Array.from({length: 120}, (_, i) => `word${i}`).join(' ');
    const l = mcLayout({...PAGE, clue}, 'Title');
    const clueLines = l.page.shapes.filter(
      s => s.kind === 'text' && s.size === 48,
    ) as {at: {y: number}}[];
    expect(clueLines.length).toBeLessThanOrEqual(8);
    for (const s of clueLines) {
      expect(s.at.y).toBeLessThan(l.boxes[0].top - 20);
    }
  });

  it("has REVEAL and CHECK at every game's spots, HINT between them", () => {
    const l = mcLayout(PAGE, 'Title');
    const zones = Object.fromEntries(l.page.zones.map(z => [z.id, z.rect]));
    const mini = miniLayout(SAMPLE_MINI, MANTA_PAGE).page.zones;
    for (const z of mini) {
      expect(zones[z.id]).toEqual(z.rect);
    }
    expect(zones.HINT).toEqual(MC_HINT_ZONE.rect);
    const rects = Object.values(zones);
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        expect(overlaps(rects[i], rects[j])).toBe(false);
      }
    }
    expect(overlaps(l.anchorZone, l.verdict)).toBe(false);
  });

  it('prints an anagram wheel: a dot per letter, around a circle', () => {
    for (const words of [[3], [3, 3], [5, 5, 5, 5]]) {
      const l = mcLayout({...PAGE, words}, 'Title');
      const letters = words.reduce((a, b) => a + b, 0);
      const {centre, radius, dots} = l.wheel;
      expect(dots).toHaveLength(letters);
      const printed = l.page.shapes.filter(s => s.kind === 'dot');
      expect(printed.map(s => (s as {at: unknown}).at)).toEqual(dots);
      for (const d of dots) {
        expect(Math.hypot(d.x - centre.x, d.y - centre.y)).toBeCloseTo(
          radius,
          -0.5,
        );
      }
      // The first at the top, then clockwise.
      expect(dots[0]).toEqual({x: centre.x, y: centre.y - radius});
      expect(dots[1].x).toBeGreaterThan(centre.x);
      // Room to write a letter at each dot.
      const gap = Math.hypot(dots[1].x - dots[0].x, dots[1].y - dots[0].y);
      expect(gap).toBeGreaterThanOrEqual(80);
      // Clear of the instructions and the buttons (a letter's height around
      // each dot), and of the boxes and the verdict.
      const instructions = l.page.shapes.filter(
        s => s.kind === 'text' && s.at.y < 2200 && s.at.y > l.boxes[0].bottom,
      ) as {at: {y: number}}[];
      const lowestText = Math.max(...instructions.map(s => s.at.y));
      const buttonsTop = Math.min(...l.page.zones.map(z => z.rect.top));
      expect(centre.y - radius - 60).toBeGreaterThan(lowestText);
      expect(centre.y + radius + 60).toBeLessThan(buttonsTop);
      expect(centre.y - radius).toBeGreaterThan(l.verdict.bottom);
    }
  });

  it('grows the wheel with the letters, up to a limit', () => {
    const c = {x: 0, y: 0};
    expect(wheelDots(3, c).radius).toBeLessThan(wheelDots(12, c).radius);
    expect(wheelDots(20, c).radius).toBe(wheelDots(40, c).radius);
  });

  it('prints no par line without a par, and no setter without one', () => {
    const texts = (l: ReturnType<typeof mcLayout>) =>
      l.page.shapes.flatMap(s => (s.kind === 'text' ? [s.text] : []));
    const plain = texts(mcLayout({...PAGE, par: null, setter: ''}, 'Title'));
    expect(plain.some(t => t.startsWith('Par '))).toBe(false);
    expect(plain.some(t => t.startsWith('by '))).toBe(false);
    const full = texts(mcLayout(PAGE, 'Title'));
    expect(full).toContain('by Made-Up Setter');
    expect(full.some(t => t.startsWith('Par 2'))).toBe(true);
  });
});
