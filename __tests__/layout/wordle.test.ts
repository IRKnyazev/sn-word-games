import {GLYPH_SETS} from '../../src/assets/glyphs.generated';
import {miniLayout} from '../../src/layout/mini';
import {intersects} from '../../src/layout/geometry';
import {
  KEY_H,
  KEY_ROWS,
  KEY_W,
  hardModeImageLayout,
  keyImageLayout,
  WORDLE_COLS,
  WORDLE_LAYOUT_VERSION,
  WORDLE_ROWS,
  WORDLE_TILE,
  wordleLayout,
} from '../../src/layout/wordle';
import {SAMPLE_MINI} from '../../src/puzzles/sample';
import {GlyphLibrary} from '../../src/render/glyphs';
import {renderLayout} from '../../src/render/raster';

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

  it("puts its two buttons exactly where the Mini's REVEAL and CHECK are", () => {
    const mini = miniLayout(SAMPLE_MINI).page.zones;
    expect(w.page.zones.map(z => z.rect)).toEqual(mini.map(z => z.rect));
    expect(w.page.zones.map(z => z.id)).toEqual(['HARD', 'CHECK']);
    // Older pages keep REVEAL's name (a tap there now explains).
    const v2 = wordleLayout('2026-11-29', 'x', undefined, 2);
    expect(v2.page.zones).toEqual(mini);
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

describe('wordleLayout version 3: HARD MODE instead of REVEAL (owner, build 1115)', () => {
  const w = wordleLayout('2026-11-30', 'x');

  it('is the version new pages get', () => {
    expect(WORDLE_LAYOUT_VERSION).toBe(3);
    expect(w.version).toBe(3);
  });

  it('prints HARD MODE (off) where REVEAL was, and no REVEAL', () => {
    const texts = w.page.shapes.flatMap(sh =>
      sh.kind === 'text' ? [sh.text] : [],
    );
    expect(texts).toContain('HARD MODE');
    expect(texts).toContain('off');
    expect(texts).not.toContain('REVEAL');
    expect(w.hardRect).toEqual(w.page.zones[0].rect);
    expect(wordleLayout('2026-11-30', 'x', undefined, 2).hardRect).toBe(
      undefined,
    );
  });

  it('keeps the grid and keyboard of version 2', () => {
    const v2 = wordleLayout('2026-11-30', 'x', undefined, 2);
    expect(w.cellRects).toEqual(v2.cellRects);
    expect(w.keyRects).toEqual(v2.keyRects);
  });

  it("draws HARD MODE on the size of the button, without pure white (a picture's white is see-through)", () => {
    const r = w.hardRect!;
    const size = {width: r.right - r.left, height: r.bottom - r.top};
    const c = renderLayout(
      hardModeImageLayout(size),
      new GlyphLibrary(GLYPH_SETS),
    );
    expect({width: c.width, height: c.height}).toEqual(size);
    expect(c.pixels.some(px => px === 0xff)).toBe(false);
  });
});

describe('wordleLayout version 2: legend and keyboard', () => {
  const w = wordleLayout(
    '2026-11-30',
    'Five letters · Monday, November 30, 2026',
    undefined,
    2,
  );
  const grid = w.page.cells.map(c => c.rect);
  const keys = Object.values(w.keyRects);

  it('is the version pages got before HARD MODE', () => {
    expect(w.version).toBe(2);
  });

  it('has every letter once, in keyboard rows', () => {
    expect(Object.keys(w.keyRects).sort().join('')).toBe(
      'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    );
    for (const row of KEY_ROWS) {
      const tops = [...row].map(l => w.keyRects[l].top);
      expect(new Set(tops).size).toBe(1);
    }
  });

  it('keeps keys apart, below the grid, above the buttons, inside the page', () => {
    const gridBottom = Math.max(...grid.map(r => r.bottom));
    const buttonsTop = Math.min(...w.page.zones.map(z => z.rect.top));
    for (const [i, k] of keys.entries()) {
      expect(k.right - k.left).toBe(KEY_W);
      expect(k.bottom - k.top).toBe(KEY_H);
      expect(k.top).toBeGreaterThan(gridBottom);
      expect(k.bottom).toBeLessThan(buttonsTop);
      expect(k.left).toBeGreaterThan(0);
      expect(k.right).toBeLessThan(1920);
      for (const other of keys.slice(i + 1)) {
        expect(intersects(k, other)).toBe(false);
      }
    }
  });

  it('prints the legend between the title and the grid', () => {
    const texts = w.page.shapes.filter(sh => sh.kind === 'text');
    const legend = texts.filter(
      sh =>
        sh.kind === 'text' &&
        /right place|another place|not in the word/.test(sh.text),
    );
    expect(legend).toHaveLength(3);
    const gridTop = Math.min(...grid.map(r => r.top));
    for (const t of legend) {
      expect(t.kind === 'text' && t.at.y).toBeLessThan(gridTop);
    }
  });

  it("draws a key's picture the size of the key", () => {
    expect(keyImageLayout('Q', 'correct').size).toEqual({
      width: KEY_W,
      height: KEY_H,
    });
  });

  it('leaves version 1 pages (made before) exactly as they were', () => {
    const v1 = wordleLayout('2026-11-29', 'x', undefined, 1);
    expect(v1.version).toBe(1);
    expect(v1.cellRects[0][0].top).toBe(300);
    expect(v1.keyRects).toEqual({});
  });
});
