/**
 * A capital letter printed the size of its box: the Minute Cryptic's
 * revealed letters and Wordle's checked guesses. Scaled from the large
 * glyph set (each pixel averages 4×4 samples), its capital height centred.
 */
import type {Size} from '../layout/geometry';
import type {GlyphLibrary} from './glyphs';
import {GreyCanvas} from './raster';

/** The capitals come from this set (scripts/glyphs.ts). */
export const CAPITAL_GLYPHS = {weight: 600, size: 128} as const;

export interface CapitalStyle {
  /** The capital's height, as a share of the box. */
  fill: number;
  /** The letter's grey. */
  ink: number;
  /** The box's grey (white is see-through on the page). */
  background: number;
}

export function capitalCanvas(
  glyphs: GlyphLibrary,
  letter: string,
  size: Size,
  style: CapitalStyle,
): GreyCanvas {
  const set = glyphs.get(CAPITAL_GLYPHS.weight, CAPITAL_GLYPHS.size);
  const g = set.glyph(letter);
  const c = new GreyCanvas(size.width, size.height);
  const bg = style.background;
  c.fill(0, 0, size.width, size.height, bg);
  const cap = set.glyph('H')?.h ?? g?.h ?? 0;
  if (!g || g.w <= 0 || g.h <= 0 || cap <= 0) {
    return c;
  }
  const k = (style.fill * size.height) / cap;
  const baseline = (size.height + cap * k) / 2;
  const x0 = (size.width - g.w * k) / 2;
  const y0 = baseline + g.dy * k;
  const top = Math.max(0, Math.floor(y0));
  const bottom = Math.min(size.height, Math.ceil(y0 + g.h * k));
  const left = Math.max(0, Math.floor(x0));
  const right = Math.min(size.width, Math.ceil(x0 + g.w * k));
  // Where each of a pixel's 4×4 samples falls in the glyph, worked out once
  // per row and per column (-1: outside the glyph).
  const cols = new Int32Array(4 * Math.max(0, right - left));
  for (let x = left; x < right; x++) {
    for (let sx = 0; sx < 4; sx++) {
      const gx = Math.floor((x + (sx + 0.5) / 4 - x0) / k);
      cols[4 * (x - left) + sx] = gx >= 0 && gx < g.w ? gx : -1;
    }
  }
  const rows = new Int32Array(4);
  const cov = g.coverage;
  for (let y = top; y < bottom; y++) {
    for (let sy = 0; sy < 4; sy++) {
      const gy = Math.floor((y + (sy + 0.5) / 4 - y0) / k);
      rows[sy] = gy >= 0 && gy < g.h ? gy * g.w : -1;
    }
    const line = y * size.width;
    for (let x = left; x < right; x++) {
      const i = 4 * (x - left);
      let sum = 0;
      for (let sy = 0; sy < 4; sy++) {
        const row = rows[sy];
        if (row < 0) {
          continue;
        }
        for (let sx = 0; sx < 4; sx++) {
          const gx = cols[i + sx];
          if (gx >= 0) {
            sum += cov[row + gx];
          }
        }
      }
      if (sum > 0) {
        const a = sum / (16 * 15);
        c.pixels[line + x] = Math.round(bg * (1 - a) + style.ink * a);
      }
    }
  }
  c.touchRows(top, bottom - 1);
  return c;
}
