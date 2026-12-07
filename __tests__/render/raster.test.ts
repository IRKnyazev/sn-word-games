import {PNG} from 'pngjs';
import {GLYPH_SETS} from '../../src/assets/glyphs.generated';
import {PUZZLE_TEMPLATES} from '../../src/assets/templates.generated';
import {miniLayout} from '../../src/layout/mini';
import {SAMPLE_MINI} from '../../src/puzzles/sample';
import {GlyphLibrary} from '../../src/render/glyphs';
import {
  drawShape,
  GreyCanvas,
  renderLayout,
  strokeSegment,
} from '../../src/render/raster';

const glyphs = new GlyphLibrary(GLYPH_SETS);

describe('glyph atlas', () => {
  it('has the sizes the Mini uses, in both weights', () => {
    expect(glyphs.sizes(400)).toEqual(expect.arrayContaining([24, 26, 28, 32]));
    expect(glyphs.sizes(700)).toEqual(
      expect.arrayContaining([24, 28, 32, 38, 44, 52]),
    );
  });

  it('measures text by advances and falls back to "?" for unknown characters', () => {
    const set = glyphs.get(400, 32);
    expect(set.measure('AB')).toBeCloseTo(set.advance('A') + set.advance('B'));
    expect(set.measure(' ')).toBeCloseTo(set.space);
    expect(set.advance('中')).toBeCloseTo(set.advance('?'));
    expect(set.glyph('A')!.coverage.some(v => v > 0)).toBe(true);
    expect(set.glyph(' ')).toBeNull();
  });

  it('picks the nearest set for a size it does not have', () => {
    expect(glyphs.get(700, 33).size).toBe(32);
    expect(glyphs.get(400, 31).weight).toBe(400);
  });
});

describe('raster shapes', () => {
  it('strokes a rect inside its edges and fills the inside', () => {
    const c = new GreyCanvas(20, 20);
    drawShape(
      c,
      {
        kind: 'rect',
        rect: {left: 2, top: 2, right: 12, bottom: 12},
        strokeWidth: 2,
        stroke: 0,
        fill: 200,
      },
      glyphs,
    );
    const at = (x: number, y: number) => c.pixels[y * 20 + x];
    expect(at(2, 2)).toBe(0);
    expect(at(3, 7)).toBe(0);
    expect(at(4, 4)).toBe(200);
    expect(at(11, 11)).toBe(0);
    expect(at(12, 12)).toBe(255);
    expect(at(1, 1)).toBe(255);
  });

  it('fills a dot, its edge part-covered', () => {
    const c = new GreyCanvas(30, 30);
    drawShape(
      c,
      {kind: 'dot', at: {x: 15, y: 15}, radius: 6, grey: 0x70},
      glyphs,
    );
    const at = (x: number, y: number) => c.pixels[y * 30 + x];
    expect(at(15, 15)).toBe(0x70);
    expect(at(10, 15)).toBe(0x70);
    expect(at(15, 15 + 8)).toBe(255);
    expect(at(2, 2)).toBe(255);
    // The edge: between the dot's grey and white.
    const edge = at(20, 15);
    expect(edge).toBeGreaterThanOrEqual(0x70);
    expect(edge).toBeLessThan(255);
    // Round, not square: a corner of its box stays white.
    expect(at(20, 20)).toBe(255);
  });

  it('draws a pen line with round ends that only darkens', () => {
    const c = new GreyCanvas(60, 40);
    const at = (x: number, y: number) => c.pixels[y * 60 + x];
    strokeSegment(c, {x: 10, y: 10}, {x: 50, y: 30}, 10);
    // On the line, black; well off it, white.
    expect(at(30, 20)).toBe(0);
    expect(at(10, 10)).toBe(0);
    expect(at(50, 30)).toBe(0);
    expect(at(30, 5)).toBe(255);
    expect(at(55, 5)).toBe(255);
    // Round past the end: one pen-radius out is white again.
    expect(at(10, 3)).toBe(255);
    expect(at(10, 6)).toBe(0);
    // Its edge part-covered.
    const edgeAt = [...Array(20).keys()].map(y => at(30, y));
    expect(edgeAt.some(v => v > 0 && v < 255)).toBe(true);
    // Drawn again, nothing changes (a tick's corner isn't darker).
    const before = Uint8Array.from(c.pixels);
    strokeSegment(c, {x: 10, y: 10}, {x: 50, y: 30}, 10);
    expect(c.pixels).toEqual(before);
    // Off the canvas: clipped, no throw.
    strokeSegment(c, {x: -20, y: -20}, {x: 100, y: 100}, 10);
    expect(at(0, 0)).toBe(0);
  });

  it('anchors text at the start, middle and end', () => {
    const left = (anchor: 'start' | 'middle' | 'end') => {
      const c = new GreyCanvas(400, 80);
      drawShape(
        c,
        {
          kind: 'text',
          at: {x: 200, y: 50},
          text: 'HHH',
          size: 32,
          weight: 700,
          anchor,
        },
        glyphs,
      );
      for (let x = 0; x < 400; x++) {
        for (let y = 0; y < 80; y++) {
          if (c.pixels[y * 400 + x] < 128) {
            return x;
          }
        }
      }
      return -1;
    };
    const w = glyphs.get(700, 32).measure('HHH');
    expect(Math.abs(left('start') - 200)).toBeLessThan(6);
    expect(Math.abs(left('middle') - (200 - w / 2))).toBeLessThan(6);
    expect(Math.abs(left('end') - (200 - w))).toBeLessThan(6);
  });
});

describe('the sample Mini drawn on the device vs. the development-time template', () => {
  it('matches resvg closely (no kerning is the only expected difference)', () => {
    const c = renderLayout(miniLayout(SAMPLE_MINI).page, glyphs);
    const ref = PNG.sync.read(
      Buffer.from(PUZZLE_TEMPLATES['mini-sample-1'].base64, 'base64'),
    );
    let sum = 0;
    let far = 0;
    for (let i = 0; i < c.width * c.height; i++) {
      const d = Math.abs(ref.data[4 * i] - c.pixels[i]);
      sum += d;
      if (d > 128) {
        far++;
      }
    }
    expect(sum / (c.width * c.height)).toBeLessThan(1.5);
    expect(far / (c.width * c.height)).toBeLessThan(0.005);
  });
});
