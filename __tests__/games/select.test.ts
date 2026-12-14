import {
  inMarkZone,
  marksFor,
  outlinedFrom,
  outlineMarks,
} from '../../src/games/mini';
import {
  cluePopup,
  describeHit,
  hitAt,
  nextOutline,
  sameEntries,
} from '../../src/games/select';
import {contains, type Rect} from '../../src/layout/geometry';
import {miniLayout} from '../../src/layout/mini';
import {buildGridPuzzle, cellKey} from '../../src/model/grid';
import {SAMPLE_MINI} from '../../src/puzzles/sample';
import type {GeometrySpec} from '../../src/sdk/types';
import {MIDI_DEF} from '../helpers/midi';

const mini = SAMPLE_MINI;
const miniL = miniLayout(mini);
const midi = buildGridPuzzle(MIDI_DEF);
const midiL = miniLayout(midi);

const centre = (r: Rect) => ({
  x: (r.left + r.right) / 2,
  y: (r.top + r.bottom) / 2,
});
const overlaps = (a: Rect, b: Rect) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const boundsOf = (g: GeometrySpec): Rect => ({
  left: Math.min(...g.points.map(q => q.x)),
  top: Math.min(...g.points.map(q => q.y)),
  right: Math.max(...g.points.map(q => q.x)),
  bottom: Math.max(...g.points.map(q => q.y)),
});

describe('where a tap can choose an entry (layout)', () => {
  it.each([
    ['Mini', mini, miniL],
    ['Midi', midi, midiL],
  ] as const)(
    '%s: a number zone per numbered square, in its top-left corner, clear of the corner marks',
    (_, p, l) => {
      const numbered = p.numbers.flat().filter(n => n > 0).length;
      expect(Object.keys(l.numberRects)).toHaveLength(numbered);
      for (const [key, r] of Object.entries(l.numberRects)) {
        const [row, col] = key.split('-').map(Number);
        const cell = l.cellRects[row][col]!;
        expect(r.left).toBe(cell.left);
        expect(r.top).toBe(cell.top);
        expect(r.right - r.left).toBeLessThanOrEqual(
          (cell.right - cell.left) / 2 + 1,
        );
        expect(r.bottom - r.top).toBeLessThanOrEqual(
          (cell.bottom - cell.top) / 2 + 1,
        );
        expect(overlaps(r, l.wrongZones[key])).toBe(false);
        expect(overlaps(r, l.revealZones[key])).toBe(false);
      }
    },
  );

  it.each([
    ['Mini', mini, miniL],
    ['Midi', midi, midiL],
  ] as const)(
    "%s: a clue's zone holds its words, not its tick box, and a list's zones don't overlap",
    (_, p, l) => {
      for (const e of p.entries) {
        const r = l.clueRects[e.id];
        expect(r).toBeDefined();
        expect(overlaps(r, l.clueBoxes[e.id])).toBe(false);
        expect(r.left).toBeGreaterThan(l.clueBoxes[e.id].right);
      }
      for (const dir of ['across', 'down'] as const) {
        const rects = p.entries
          .filter(e => e.direction === dir)
          .map(e => l.clueRects[e.id]);
        rects.forEach((a, i) =>
          rects.slice(i + 1).forEach(b => expect(overlaps(a, b)).toBe(false)),
        );
      }
    },
  );

  it("a Midi's clue zones are inside its panel", () => {
    const panel = midiL.cluePanel!.rect;
    for (const r of Object.values(midiL.clueRects)) {
      expect(r.top).toBeGreaterThanOrEqual(panel.top);
      expect(r.bottom).toBeLessThanOrEqual(panel.bottom);
    }
  });

  it("an entry's squares run from its first to its last", () => {
    for (const e of mini.entries) {
      const r = miniL.entryRects[e.id];
      const first = miniL.cellRects[e.cells[0].row][e.cells[0].col]!;
      const last =
        miniL.cellRects[e.cells[e.cells.length - 1].row][
          e.cells[e.cells.length - 1].col
        ]!;
      expect(r).toEqual({
        left: first.left,
        top: first.top,
        right: last.right,
        bottom: last.bottom,
      });
    }
  });
});

describe('what a tap touched', () => {
  it('a square shared by an Across and a Down: both, Across first', () => {
    // 1A and 1D both start in the top-left square.
    const hit = hitAt(mini, miniL, centre(miniL.numberRects['0-0']));
    expect(hit).toEqual({kind: 'number', number: 1, entries: ['1A', '1D']});
  });

  it('a number that starts only a Down', () => {
    const hit = hitAt(mini, miniL, centre(miniL.numberRects['0-1']));
    expect(hit).toEqual({kind: 'number', number: 2, entries: ['2D']});
  });

  it("the middle of a square, a clue's tick box and the margins are nothing", () => {
    const cell = miniL.cellRects[2][2]!;
    expect(hitAt(mini, miniL, centre(cell))).toBeNull();
    expect(hitAt(mini, miniL, centre(miniL.clueBoxes['5A']))).toBeNull();
    expect(hitAt(mini, miniL, {x: 40, y: 1200})).toBeNull();
  });

  it("a clue's words", () => {
    const r = miniL.clueRects['7A'];
    expect(hitAt(mini, miniL, {x: r.left + 30, y: centre(r).y})).toEqual({
      kind: 'clue',
      entries: ['7A'],
    });
  });

  it('on a Midi with one list at a time, a spot in the panel is a clue of each list', () => {
    const across = midi.entries.find(e => e.direction === 'across')!;
    const r = midiL.clueRects[across.id];
    const hit = hitAt(midi, midiL, {x: r.left + 10, y: r.top + 10});
    expect(hit?.kind).toBe('clue');
    expect(hit?.entries).toContain(across.id);
    expect(hit!.entries.length).toBeLessThanOrEqual(2);
  });
});

describe('what gets outlined', () => {
  const number = {kind: 'number' as const, number: 1, entries: ['1A', '1D']};
  const clue = (id: string) => ({kind: 'clue' as const, entries: [id]});

  it('a number outlines all its entries, whatever was before', () => {
    expect(nextOutline(mini, number, [])).toEqual(['1A', '1D']);
    expect(nextOutline(mini, number, ['7A'])).toEqual(['1A', '1D']);
    expect(nextOutline(mini, number, ['1A', '1D'])).toEqual(['1A', '1D']);
  });

  it('a clue outlines itself; the same clue again takes it off', () => {
    expect(nextOutline(mini, clue('7A'), [])).toEqual(['7A']);
    expect(nextOutline(mini, clue('7A'), ['1A', '1D'])).toEqual(['7A']);
    expect(nextOutline(mini, clue('7A'), ['7A'])).toEqual([]);
  });

  it('on a Midi, the clue of the list on show', () => {
    const a = midi.entries.find(e => e.direction === 'across')!.id;
    const d = midi.entries.find(e => e.direction === 'down')!.id;
    const both = {kind: 'clue' as const, entries: [a, d]};
    expect(nextOutline(midi, both, [], 'down')).toEqual([d]);
    expect(nextOutline(midi, both, [], 'across')).toEqual([a]);
    // A clue only of the other list isn't on the page: nothing changes.
    expect(nextOutline(midi, clue(a), ['X'], 'down')).toEqual(['X']);
  });

  it('compares as sets', () => {
    expect(sameEntries(['1A', '1D'], ['1D', '1A'])).toBe(true);
    expect(sameEntries(['1A'], ['1A', '1D'])).toBe(false);
    expect(sameEntries([], [])).toBe(true);
  });
});

describe('the popup and the log', () => {
  it('shows each clue with its number, direction and length', () => {
    const text = cluePopup(mini, ['1A', '1D']);
    const a = mini.entries.find(e => e.id === '1A')!;
    const d = mini.entries.find(e => e.id === '1D')!;
    expect(text).toBe(
      `1 Across (${a.cells.length})\n${a.clue}\n\n1 Down (${d.cells.length})\n${d.clue}`,
    );
  });

  it('logs numbers and entry ids only, never clue text', () => {
    expect(
      describeHit({kind: 'number', number: 1, entries: ['1A', '1D']}),
    ).toBe('number 1 (1A, 1D)');
    expect(describeHit({kind: 'clue', entries: ['3A', '3D']})).toBe(
      'clue 3A or 3D',
    );
  });
});

describe('the outline on the page', () => {
  it.each([
    ['Mini', mini, miniL],
    ['Midi', midi, midiL],
  ] as const)(
    "%s: a grey band just inside the entry's squares, clear of the printed number",
    (_, p, l) => {
      for (const e of p.entries) {
        const run = l.entryRects[e.id];
        const marks = outlineMarks(run);
        expect(marks).toHaveLength(4);
        for (const g of marks) {
          expect(g.penColor).toBe(0x9d);
          const b = boundsOf(g);
          expect(b.left).toBeGreaterThanOrEqual(run.left + 3);
          expect(b.right).toBeLessThanOrEqual(run.right - 3);
          expect(b.top).toBeGreaterThanOrEqual(run.top + 3);
          expect(b.bottom).toBeLessThanOrEqual(run.bottom - 3);
          // A 3 px line's far edge stays outside where the number is printed
          // (7 px in on a Midi, 10 on a Mini; from 12 px down).
          const inner = Math.max(b.left - run.left, b.top - run.top);
          if (b.left === b.right) {
            expect(
              Math.min(b.left - run.left, run.right - b.right) + 2,
            ).toBeLessThanOrEqual(p.kind === 'midi' ? 8 : 10);
          } else {
            expect(
              Math.min(b.top - run.top, run.bottom - b.bottom) + 2,
            ).toBeLessThanOrEqual(p.kind === 'midi' ? 8 : 10);
          }
          expect(inner).toBeGreaterThan(0);
        }
      }
    },
  );

  it('marksFor draws the outlined entries under the other marks', () => {
    const plain = marksFor(mini, miniL, null, new Set(['2-2']));
    const outlined = marksFor(
      mini,
      miniL,
      null,
      new Set(['2-2']),
      undefined,
      undefined,
      ['7A'],
    );
    expect(outlined).toHaveLength(plain.length + 4);
    expect(outlined.slice(1, 5)).toEqual(outlineMarks(miniL.entryRects['7A']));
  });

  it('reads back which entries are outlined, ends either way and a pixel or two off', () => {
    const marks = marksFor(mini, miniL, null, new Set(), undefined, undefined, [
      '1A',
      '1D',
    ]);
    const asRead = marks.map((g, i) => ({
      penColor: g.penColor,
      markPoints:
        i % 2 === 0
          ? [...g.points].reverse()
          : g.points.map(q => ({x: q.x + 2, y: q.y - 1})),
    }));
    expect(outlinedFrom(mini, miniL, asRead)).toEqual(['1A', '1D']);
    // One side erased (owner, build 1115): still outlined, so the next
    // write puts it back. Two sides gone: not outlined.
    const sides = outlineMarks(miniL.entryRects['5A']).map(g => ({
      penColor: g.penColor,
      markPoints: g.points,
    }));
    expect(outlinedFrom(mini, miniL, sides.slice(1))).toEqual(['5A']);
    expect(outlinedFrom(mini, miniL, sides.slice(2))).toEqual([]);
    expect(outlinedFrom(mini, miniL, [])).toEqual([]);
  });

  it('an outline line is one of our marks; ink in the middle of a square is not', () => {
    for (const g of outlineMarks(miniL.entryRects['8A'])) {
      expect(inMarkZone(miniL, boundsOf(g))).toBe(true);
    }
    const cell = miniL.cellRects[3][2]!;
    const mid = centre(cell);
    expect(
      inMarkZone(miniL, {
        left: mid.x - 30,
        top: mid.y - 30,
        right: mid.x + 30,
        bottom: mid.y + 30,
      }),
    ).toBe(false);
  });

  it('the band leaves the reveal and wrong-square corners to their own marks', () => {
    // A corner zone never holds an outline line whole (revealedFrom).
    for (const run of Object.values(miniL.entryRects)) {
      for (const g of outlineMarks(run)) {
        const b = boundsOf(g);
        for (const z of [
          ...Object.values(miniL.revealZones),
          ...Object.values(miniL.wrongZones),
        ]) {
          expect(
            contains(z, {x: b.left, y: b.top}) &&
              contains(z, {x: b.right, y: b.bottom}),
          ).toBe(false);
        }
      }
    }
  });

  it('every numbered square starts an entry', () => {
    for (const key of Object.keys(miniL.numberRects)) {
      expect(mini.entries.some(e => cellKey(e.cells[0]) === key)).toBe(true);
    }
  });
});
