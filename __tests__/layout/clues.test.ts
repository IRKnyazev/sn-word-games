import {cluePageLayouts, planCluePages} from '../../src/layout/clues';
import {
  dailyCell,
  dailyNumberSize,
  DAILY_GRID,
  miniLayout,
} from '../../src/layout/mini';
import {buildGridPuzzle} from '../../src/model/grid';
import {renderLayout} from '../../src/render/raster';
import {GlyphLibrary} from '../../src/render/glyphs';
import {GLYPH_SETS} from '../../src/assets/glyphs.generated';
import {dailyDef} from '../helpers/daily';

const puzzle = (side: 15 | 21) =>
  buildGridPuzzle({
    ...dailyDef(side),
    id: `nyt-daily-2026-12-1${side === 15 ? 2 : 3}`,
    title: 'The Crossword · Invented',
  });

describe("the Crossword's grid page (owner, 2026-12-13; invented)", () => {
  it.each([
    [15, 114, 24],
    [21, 81, 20],
  ] as const)(
    'a %i×%i grid fills the width with %i px squares',
    (side, cell, numSize) => {
      const p = puzzle(side);
      expect(dailyCell(p)).toBe(cell);
      expect(dailyNumberSize(cell)).toBe(numSize);
      const l = miniLayout(p);
      const rects = l.cellRects.flat().filter(Boolean);
      const right = Math.max(...rects.map(r => r!.right));
      const left = Math.min(...rects.map(r => r!.left));
      const bottom = Math.max(...rects.map(r => r!.bottom));
      expect(right - left).toBeLessThanOrEqual(DAILY_GRID);
      // Writing stays above 85% of the page.
      expect(bottom).toBeLessThan(2176);
      // No clues on this page: nothing to tick or tap there.
      expect(l.clueBoxes).toEqual({});
      expect(l.clueRects).toEqual({});
      expect(l.clueLines).toBeUndefined();
      expect(l.cluePanel).toBeUndefined();
      expect(l.page.zones.map(z => z.id)).toEqual(['REVEAL', 'CHECK']);
      // Every numbered square can be tapped for its clues.
      const numbered = p.numbers.flat().filter(x => x > 0).length;
      expect(Object.keys(l.numberRects)).toHaveLength(numbered);
      for (const r of Object.values(l.numberRects)) {
        expect(r.right - r.left).toBeLessThanOrEqual(cell / 2);
      }
      expect(
        l.page.shapes.some(
          s => s.kind === 'text' && /clues are on the next page/.test(s.text),
        ),
      ).toBe(true);
    },
  );

  it('draws with the glyphs there are (20 px numbers on Sunday)', () => {
    const glyphs = new GlyphLibrary(GLYPH_SETS);
    for (const side of [15, 21] as const) {
      const canvas = renderLayout(miniLayout(puzzle(side)).page, glyphs);
      expect(canvas.width).toBe(1920);
    }
    expect(GLYPH_SETS.some(g => g.weight === 700 && g.size === 20)).toBe(true);
  });
});

describe("the Crossword's clue pages (owner, 2026-12-13; invented)", () => {
  it('fits a weekday on one page and Sunday on two', () => {
    expect(planCluePages(puzzle(15)).pages).toBe(1);
    expect(cluePageLayouts(puzzle(15))).toHaveLength(1);
    expect(planCluePages(puzzle(21)).pages).toBeLessThanOrEqual(2);
  });

  it.each([15, 21] as const)(
    'prints every clue of a %i×%i once, inside its column and the page',
    side => {
      const p = puzzle(side);
      const pages = cluePageLayouts(p);
      const {style} = planCluePages(p);
      const numbers = pages.flatMap(pg =>
        pg.shapes.filter(
          s =>
            s.kind === 'text' &&
            s.weight === 700 &&
            s.size === style.size &&
            /^\d+$/.test(s.text),
        ),
      );
      expect(numbers).toHaveLength(p.entries.length);
      for (const pg of pages) {
        expect(pg.id).toMatch(/^xwclues-/);
        expect(pg.cells).toEqual([]);
        expect(pg.zones).toEqual([]);
        for (const s of pg.shapes) {
          if (s.kind !== 'text') {
            continue;
          }
          expect(s.at.y).toBeLessThanOrEqual(2520);
          expect(s.at.y).toBeGreaterThan(0);
          if (s.anchor === 'start' && s.size === style.size) {
            // Each column's text ends before the next column starts.
            const col = [100, 693, 1286].filter(x => x <= s.at.x).pop()!;
            const width = s.text.length * s.size * 0.52;
            expect(s.at.x + width).toBeLessThanOrEqual(col + 560 + 2);
          }
        }
      }
      const headings = pages.flatMap(pg =>
        pg.shapes.filter(
          s => s.kind === 'text' && (s.text === 'Across' || s.text === 'Down'),
        ),
      );
      expect(headings).toHaveLength(2);
      const glyphs = new GlyphLibrary(GLYPH_SETS);
      for (const pg of pages) {
        expect(renderLayout(pg, glyphs).height).toBe(2560);
      }
    },
  );
});
