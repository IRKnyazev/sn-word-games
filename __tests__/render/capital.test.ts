import {GLYPH_SETS} from '../../src/assets/glyphs.generated';
import {capitalCanvas} from '../../src/render/capital';
import {GlyphLibrary} from '../../src/render/glyphs';
import {encodeGreyAsRgbPng} from '../../src/render/png';

const glyphs = new GlyphLibrary(GLYPH_SETS);
const SIZE = {width: 222, height: 222};

/** The letter's box (pixels not the background) and its darkest grey. */
function inked(c: ReturnType<typeof capitalCanvas>, bg: number) {
  let [top, bottom, left, right, darkest] = [Infinity, -1, Infinity, -1, 255];
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      const v = c.pixels[y * c.width + x];
      if (v !== bg) {
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
        left = Math.min(left, x);
        right = Math.max(right, x);
        darkest = Math.min(darkest, v);
      }
    }
  }
  return {top, bottom, left, right, darkest};
}

describe('capitalCanvas', () => {
  it('draws the capital in its ink on the background, centred, at the share asked', () => {
    const style = {fill: 0.5, ink: 0, background: 0x9d};
    const c = capitalCanvas(glyphs, 'H', SIZE, style);
    expect(c.pixels[0]).toBe(0x9d);
    expect(c.pixels[c.pixels.length - 1]).toBe(0x9d);
    const b = inked(c, 0x9d);
    expect(b.darkest).toBe(0);
    expect(Math.abs(b.bottom - b.top + 1 - 0.5 * SIZE.height)).toBeLessThan(4);
    expect(Math.abs(b.top - (SIZE.height - 1 - b.bottom))).toBeLessThanOrEqual(
      2,
    );
    expect(Math.abs(b.left - (SIZE.width - 1 - b.right))).toBeLessThanOrEqual(
      2,
    );
  });

  it('never draws a pixel lighter than the background or darker than the ink', () => {
    for (const background of [0xff, 0xc9, 0x9d]) {
      const c = capitalCanvas(glyphs, 'W', SIZE, {
        fill: 0.5,
        ink: 0,
        background,
      });
      expect(Math.max(...c.pixels)).toBe(background);
      expect(Math.min(...c.pixels)).toBe(0);
    }
  });

  it('marks the rows it draws, so the encoder may skip the rest', () => {
    for (const background of [0xff, 0x9d]) {
      for (const letter of 'AGJQY') {
        const c = capitalCanvas(
          glyphs,
          letter,
          {width: 97, height: 131},
          {
            fill: 0.55,
            ink: 0x60,
            background,
          },
        );
        expect(
          Buffer.from(
            encodeGreyAsRgbPng(c.pixels, c.width, c.height, c.changed),
          ).equals(
            Buffer.from(encodeGreyAsRgbPng(c.pixels, c.width, c.height)),
          ),
        ).toBe(true);
      }
    }
  });

  it('leaves the box plain for a character the set lacks', () => {
    const c = capitalCanvas(glyphs, '7', SIZE, {
      fill: 0.5,
      ink: 0,
      background: 0xc9,
    });
    expect(c.pixels.every(v => v === 0xc9)).toBe(true);
  });
});
