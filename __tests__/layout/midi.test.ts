import {TICK_MEMORY_ZONE} from '../../src/games/ticks';
import {intersects} from '../../src/layout/geometry';
import {
  MIDI_LAYOUT_VERSION,
  MIDI_MIN_CELL,
  MIDI_TAB_ZONES,
  miniLayout,
  overlayLayout,
  planMidi,
  planMidiPanel,
} from '../../src/layout/mini';
import {buildGridPuzzle} from '../../src/model/grid';
import {SAMPLE_MINI} from '../../src/puzzles/sample';
import {MIDI_DEF} from '../helpers/midi';

// Layout version 1 (every clue printed): the first Midis made.
const v1 = (q: ReturnType<typeof buildGridPuzzle>) => {
  const pl = planMidi(q);
  return miniLayout(q, undefined, {
    version: 1,
    cell: pl.cell,
    style: pl.styleIndex,
  });
};

describe('the Midi on one page, every clue printed (version 1)', () => {
  const p = buildGridPuzzle({...MIDI_DEF, id: 'nyt-midi-2026-11-29'});
  const lay = v1(p);
  const plan = planMidi(p);

  it('fits a 10×9 grid and 39 clues above the buttons', () => {
    expect(p.width).toBe(10);
    expect(p.entries.length).toBe(39);
    expect(lay.cluesFit).toBe(true);
    expect(plan.cell).toBeGreaterThanOrEqual(MIDI_MIN_CELL);
    expect(plan.cell).toBeLessThanOrEqual(130);
    const buttonsTop = Math.min(...lay.page.zones.map(z => z.rect.top));
    for (const b of Object.values(lay.clueBoxes)) {
      expect(b.bottom).toBeLessThan(buttonsTop);
    }
  });

  it('gives every clue a mark box, none overlapping, all below the grid', () => {
    const boxes = Object.values(lay.clueBoxes);
    expect(Object.keys(lay.clueBoxes).sort()).toEqual(
      p.entries.map(e => e.id).sort(),
    );
    const gridBottom = Math.max(...lay.page.cells.map(c => c.rect.bottom));
    boxes.forEach((b, i) => {
      expect(b.top).toBeGreaterThan(gridBottom);
      for (const o of boxes.slice(i + 1)) {
        expect(intersects(b, o)).toBe(false);
      }
    });
  });

  it('flows Across then Down through two columns, never ending one with a heading', () => {
    expect(plan.columns).toHaveLength(2);
    for (const col of plan.columns) {
      expect(col[col.length - 1].heading).toBeUndefined();
    }
    const order = plan.columns.flat().map(i => i.heading ?? i.entry?.id);
    expect(order[0]).toBe('Across');
    expect(order.indexOf('Down')).toBe(
      p.entries.filter(e => e.direction === 'across').length + 1,
    );
  });

  it('is the same every time (CHECK must match the printed page)', () => {
    expect(v1(p)).toEqual(lay);
  });

  it('leaves the Mini as it was', () => {
    // The Mini keeps its own rule: 1300 px across the grid, 4 px lines.
    const mini = miniLayout(SAMPLE_MINI);
    const c = mini.page.cells[0].rect;
    expect(c.right - c.left).toBe(Math.floor(1300 / SAMPLE_MINI.width));
  });

  it('says when even the smallest squares and text do not fit', () => {
    const huge = buildGridPuzzle({
      ...MIDI_DEF,
      across: Object.fromEntries(
        Object.entries(MIDI_DEF.across).map(([k, v]) => [k, `${v} ${v} ${v}`]),
      ),
      down: Object.fromEntries(
        Object.entries(MIDI_DEF.down).map(([k, v]) => [k, `${v} ${v} ${v}`]),
      ),
    });
    expect(v1(huge).cluesFit).toBe(false);
  });
});

describe('Midi layout limits', () => {
  const p = buildGridPuzzle({...MIDI_DEF, id: 'nyt-midi-2026-11-29'});

  it('refuses grids that would need squares under the minimum', () => {
    const rows = Array.from({length: 9}, () => 'AB'.repeat(7)); // 14 wide
    const wide = buildGridPuzzle({
      id: 'w',
      kind: 'midi',
      title: 't',
      byline: 'b',
      rows,
      across: Object.fromEntries(
        Array.from({length: 9}, (_, i) => [i === 0 ? 1 : 14 + i, 'x']),
      ),
      down: Object.fromEntries(
        Array.from({length: 14}, (_, i) => [i + 1, 'x']),
      ),
    });
    expect(planMidi(wide).fits).toBe(false);
  });

  it('keeps tick boxes at least 30 px', () => {
    for (const b of Object.values(v1(p).clueBoxes)) {
      expect(b.right - b.left).toBeGreaterThanOrEqual(30);
    }
  });

  it('uses a recorded square size and style as given', () => {
    const fixed = miniLayout(p, undefined, {version: 1, cell: 105, style: 2});
    const r = fixed.page.cells[0].rect;
    expect(r.right - r.left).toBe(105);
  });
});

describe('the Midi with one list at a time (version 3, new pages)', () => {
  const p = buildGridPuzzle({...MIDI_DEF, id: 'nyt-midi-2026-11-29'});
  const lay = miniLayout(p);
  const panel = lay.cluePanel!;

  it('is what new Midi pages get, with bigger squares than version 1', () => {
    expect(MIDI_LAYOUT_VERSION).toBe(3);
    expect(panel.version).toBe(3);
    // The panel is printed empty: no clue text on the template.
    const clueTexts = new Set(p.entries.map(e => e.clue));
    expect(
      lay.page.shapes.some(sh => sh.kind === 'text' && clueTexts.has(sh.text)),
    ).toBe(false);
    const c = lay.page.cells[0].rect;
    expect(c.right - c.left).toBeGreaterThan(planMidi(p).cell);
    expect(c.right - c.left).toBeGreaterThanOrEqual(145);
    expect(lay.cluesFit).toBe(true);
    expect(planMidiPanel(p).style.size).toBeGreaterThanOrEqual(28);
  });

  it('puts the panel below the grid and above the buttons, the tabs between them', () => {
    const gridBottom = Math.max(...lay.page.cells.map(c => c.rect.bottom));
    expect(panel.rect.top).toBeGreaterThan(gridBottom);
    const zones = lay.page.zones;
    expect(panel.rect.bottom).toBeLessThan(
      Math.min(...zones.map(z => z.rect.top)),
    );
    const [reveal, check] = [
      zones.find(z => z.id === 'REVEAL')!,
      zones.find(z => z.id === 'CHECK')!,
    ];
    for (const t of MIDI_TAB_ZONES) {
      expect(t.rect.left).toBeGreaterThan(reveal.rect.right);
      expect(t.rect.right).toBeLessThan(check.rect.left);
    }
  });

  it('gives each list its own boxes, none overlapping within a list, all in the panel', () => {
    for (const dir of ['across', 'down'] as const) {
      const boxes = p.entries
        .filter(e => e.direction === dir)
        .map(e => lay.clueBoxes[e.id]);
      boxes.forEach((b, i) => {
        expect(b.top).toBeGreaterThanOrEqual(panel.rect.top);
        expect(b.bottom).toBeLessThanOrEqual(panel.rect.bottom);
        for (const o of boxes.slice(i + 1)) {
          expect(intersects(b, o)).toBe(false);
        }
      });
    }
  });

  it('draws the Down pictures the size of the areas they cover', () => {
    const o = overlayLayout(panel.downShapes, panel.rect);
    expect(o.size).toEqual({
      width: panel.rect.right - panel.rect.left,
      height: panel.rect.bottom - panel.rect.top,
    });
    expect(
      panel.downShapes.some(sh => sh.kind === 'text' && sh.text === 'Down'),
    ).toBe(true);
  });

  it('leaves the right margin free for the ticks the page remembers', () => {
    // The widest Midi: 15 squares across.
    const wide = buildGridPuzzle({
      id: 'nyt-midi-2026-11-30',
      kind: 'midi',
      title: 'Wide',
      byline: 'Invented',
      rows: Array.from({length: 5}, () => 'ABCDEFGHIJKLMNO'),
      across: {1: 'One', 16: 'Two', 17: 'Three', 18: 'Four', 19: 'Five'},
      down: Object.fromEntries(
        Array.from({length: 15}, (_, i) => [i + 1, `Down ${i + 1}`]),
      ),
    });
    for (const l of [lay, miniLayout(wide)]) {
      const right = (sh: (typeof l.page.shapes)[number]) =>
        sh.kind === 'rect'
          ? sh.rect.right
          : sh.kind === 'line'
          ? Math.max(sh.from.x, sh.to.x)
          : sh.at.x;
      const shapes = [
        ...l.page.shapes,
        ...l.cluePanel!.lists.across,
        ...l.cluePanel!.lists.down,
      ];
      for (const sh of shapes) {
        expect(right(sh)).toBeLessThan(TICK_MEMORY_ZONE.left);
      }
      expect(l.cluePanel!.rect.right).toBeLessThan(TICK_MEMORY_ZONE.left);
    }
  });

  it('is the same every time', () => {
    expect(miniLayout(p)).toEqual(lay);
  });
});
