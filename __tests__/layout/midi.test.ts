import {intersects} from '../../src/layout/geometry';
import {MIDI_MIN_CELL, miniLayout, planMidi} from '../../src/layout/mini';
import {buildGridPuzzle} from '../../src/model/grid';
import {SAMPLE_MINI} from '../../src/puzzles/sample';
import {MIDI_DEF} from '../helpers/midi';

describe('the Midi on one page', () => {
  const p = buildGridPuzzle({...MIDI_DEF, id: 'nyt-midi-2026-11-29'});
  const lay = miniLayout(p);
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
    expect(miniLayout(p)).toEqual(lay);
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
    expect(miniLayout(huge).cluesFit).toBe(false);
  });
});
