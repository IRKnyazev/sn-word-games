import {miniLayout} from '../../src/layout/mini';
import {
  WORDLE_COLS,
  WORDLE_ROWS,
  WORDLE_TILE,
  wordleLayout,
} from '../../src/layout/wordle';
import {SAMPLE_MINI} from '../../src/puzzles/sample';

describe('wordleLayout', () => {
  const w = wordleLayout(
    '2026-11-29',
    'Five letters · Sunday, November 29, 2026',
  );

  it('has 6 rows of 5 squares, one word group per row', () => {
    expect(w.page.cells).toHaveLength(WORDLE_ROWS * WORDLE_COLS);
    expect(w.page.groups.map(g => g.cellIds.length)).toEqual(Array(6).fill(5));
    expect(Object.keys(w.tileRects)).toHaveLength(30);
  });

  it('keeps the writing area well above the buttons and inside the page', () => {
    const bottom = Math.max(...w.page.cells.map(c => c.rect.bottom));
    expect(bottom).toBeLessThan(2176); // 85% of 2560
    for (const c of w.page.cells) {
      expect(c.rect.left).toBeGreaterThanOrEqual(0);
      expect(c.rect.right).toBeLessThanOrEqual(1920);
    }
  });

  it('puts REVEAL and CHECK exactly where the Mini has them', () => {
    const mini = miniLayout(SAMPLE_MINI).page.zones;
    expect(w.page.zones).toEqual(mini);
  });

  it('gives each square a tile area inside its border', () => {
    const r = w.tileRects['0-0'];
    expect(r.right - r.left).toBe(WORDLE_TILE);
    expect(r.bottom - r.top).toBe(WORDLE_TILE);
    const cell = w.cellRects[0][0];
    expect(r.left).toBeGreaterThan(cell.left);
    expect(r.right).toBeLessThan(cell.right);
  });

  it('is the same every time (CHECK must match the printed page)', () => {
    expect(
      wordleLayout('2026-11-29', 'Five letters · Sunday, November 29, 2026'),
    ).toEqual(w);
  });
});
