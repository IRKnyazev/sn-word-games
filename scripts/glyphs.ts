/* eslint-disable no-bitwise -- byte-level font and bitmap code */
/**
 * Glyph atlas for drawing pages on the device (M2): every glyph of Libre
 * Franklin (OFL) at the sizes the layouts use, rasterised by resvg exactly
 * as the development-time templates are, stored as 4-bit coverage (the
 * Manta shows 16 greys), with advance widths from the font's hmtx table.
 * No kerning (the device renderer places glyphs by advance only).
 */
import {readFileSync} from 'node:fs';
import {Resvg} from '@resvg/resvg-js';

export interface GlyphSetSpec {
  weight: 400 | 600 | 700;
  size: number;
  /** Only these characters (default: GLYPH_CHARS). */
  chars?: string;
}

/**
 * Sizes the Mini layouts draw text at (see src/layout/mini.ts), and the
 * capitals printed in a box (semi-bold, scaled to fit): the Minute
 * Cryptic's revealed letters and Wordle's checked guesses
 * (src/render/capital.ts CAPITAL_GLYPHS).
 */
export const GLYPH_SETS: GlyphSetSpec[] = [
  ...[24, 26, 28, 32, 48].map(size => ({weight: 400 as const, size})),
  ...[24, 28, 32, 38, 44, 52].map(size => ({weight: 700 as const, size})),
  // The daily Crossword's square numbers in Sunday's smaller squares.
  {weight: 700, size: 20, chars: '0123456789'},
  {weight: 600, size: 128, chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'},
];

/** Printable ASCII (space is advance-only) plus typography common in clues. */
export const GLYPH_CHARS =
  Array.from({length: 0x7e - 0x21 + 1}, (_, i) =>
    String.fromCharCode(0x21 + i),
  ).join('') +
  '‘’“”–—…•·×°½¼¾éèêëáàâäåãíìîïóòôöõøúùûüýÿñçÉÈÊËÁÀÂÄÅÍÎÓÔÖØÚÜÑÇœŒæÆß';

interface Ttf {
  unitsPerEm: number;
  ascender: number;
  descender: number;
  advanceOf(ch: string): number | null;
}

/** Just enough TrueType parsing for advance widths (head, hhea, hmtx, cmap 4). */
export function parseTtf(buf: Buffer): Ttf {
  const numTables = buf.readUInt16BE(4);
  const tables: Record<string, number> = {};
  for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16;
    tables[buf.toString('ascii', rec, rec + 4)] = buf.readUInt32BE(rec + 8);
  }
  const unitsPerEm = buf.readUInt16BE(tables.head + 18);
  const ascender = buf.readInt16BE(tables.hhea + 4);
  const descender = buf.readInt16BE(tables.hhea + 6);
  const numHMetrics = buf.readUInt16BE(tables.hhea + 34);
  const advance = (gid: number) =>
    buf.readUInt16BE(tables.hmtx + 4 * Math.min(gid, numHMetrics - 1));

  // cmap: the Windows Unicode BMP subtable, format 4.
  const cmap = tables.cmap;
  const n = buf.readUInt16BE(cmap + 2);
  let sub = -1;
  for (let i = 0; i < n; i++) {
    const rec = cmap + 4 + i * 8;
    if (buf.readUInt16BE(rec) === 3 && buf.readUInt16BE(rec + 2) === 1) {
      sub = cmap + buf.readUInt32BE(rec + 4);
    }
  }
  if (sub < 0 || buf.readUInt16BE(sub) !== 4) {
    throw new Error('no cmap format 4 subtable');
  }
  const segX2 = buf.readUInt16BE(sub + 6);
  const ends = sub + 14;
  const starts = ends + segX2 + 2;
  const deltas = starts + segX2;
  const offsets = deltas + segX2;
  const glyphId = (code: number): number => {
    for (let i = 0; i < segX2 / 2; i++) {
      const end = buf.readUInt16BE(ends + 2 * i);
      if (code > end) {
        continue;
      }
      const start = buf.readUInt16BE(starts + 2 * i);
      if (code < start) {
        return 0;
      }
      const delta = buf.readInt16BE(deltas + 2 * i);
      const ro = buf.readUInt16BE(offsets + 2 * i);
      if (ro === 0) {
        return (code + delta) & 0xffff;
      }
      const g = buf.readUInt16BE(offsets + 2 * i + ro + 2 * (code - start));
      return g === 0 ? 0 : (g + delta) & 0xffff;
    }
    return 0;
  };
  return {
    unitsPerEm,
    ascender,
    descender,
    advanceOf(ch) {
      const g = glyphId(ch.codePointAt(0) ?? 0);
      return g === 0 ? null : advance(g);
    },
  };
}

export interface GlyphSetData {
  weight: number;
  size: number;
  ascent: number;
  descent: number;
  /** Advance of a space, px. */
  space: number;
  chars: string;
  /** Per char: advance (px, 2 decimals). */
  adv: number[];
  /** Per char: w, h, dx (from the pen), dy (from the baseline, negative up). */
  box: number[];
  /** 4-bit coverage, two pixels per byte, glyph after glyph, row by row. */
  data: string;
}

const escape = (c: string) =>
  c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c;

export function renderGlyphSet(
  spec: GlyphSetSpec,
  fontFile: string,
  fontFiles: string[],
  family: string,
): GlyphSetData {
  const ttf = parseTtf(readFileSync(fontFile));
  const px = (units: number) => (units * spec.size) / ttf.unitsPerEm;
  const chars = [...(spec.chars ?? GLYPH_CHARS)].filter(
    c => ttf.advanceOf(c) !== null,
  );
  // One SVG with every glyph in its own cell, rendered once.
  const cell = Math.ceil(spec.size * 2);
  const pad = Math.ceil(spec.size * 0.5);
  const base = Math.ceil(spec.size * 1.3);
  const cols = 16;
  const rows = Math.ceil(chars.length / cols);
  const texts = chars.map((c, i) => {
    const x = (i % cols) * cell + pad;
    const y = Math.floor(i / cols) * cell + base;
    return `<text x="${x}" y="${y}">${escape(c)}</text>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${
    cols * cell
  }" height="${rows * cell}" font-family="${family}" font-size="${
    spec.size
  }" font-weight="${spec.weight}" fill="#000000">${texts.join('')}</svg>`;
  const img = new Resvg(svg, {
    fitTo: {mode: 'original'},
    font: {fontFiles, loadSystemFonts: false, defaultFontFamily: family},
  }).render();
  const W = img.width;
  const pixels = img.pixels;
  const adv: number[] = [];
  const box: number[] = [];
  const bytes: number[] = [];
  chars.forEach((c, i) => {
    const ox = (i % cols) * cell;
    const oy = Math.floor(i / cols) * cell;
    const q = (x: number, y: number) =>
      Math.round((pixels[((oy + y) * W + ox + x) * 4 + 3] * 15) / 255);
    let l = cell;
    let t = cell;
    let r = -1;
    let b = -1;
    for (let y = 0; y < cell; y++) {
      for (let x = 0; x < cell; x++) {
        if (q(x, y) > 0) {
          l = Math.min(l, x);
          t = Math.min(t, y);
          r = Math.max(r, x);
          b = Math.max(b, y);
        }
      }
    }
    adv.push(Math.round(px(ttf.advanceOf(c) ?? 0) * 100) / 100);
    if (r < 0) {
      box.push(0, 0, 0, 0);
      return;
    }
    const w = r - l + 1;
    const h = b - t + 1;
    box.push(w, h, l - pad, t - base);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x += 2) {
        const hi = q(l + x, t + y);
        const lo = x + 1 < w ? q(l + x + 1, t + y) : 0;
        bytes.push((hi << 4) | lo);
      }
    }
  });
  return {
    weight: spec.weight,
    size: spec.size,
    ascent: Math.round(px(ttf.ascender) * 100) / 100,
    descent: Math.round(px(-ttf.descender) * 100) / 100,
    space: Math.round(px(ttf.advanceOf(' ') ?? 0) * 100) / 100,
    chars: chars.join(''),
    adv,
    box,
    data: Buffer.from(bytes).toString('base64'),
  };
}

export function glyphsSource(sets: GlyphSetData[]): string {
  return `// Generated by scripts/render-templates.ts from Libre Franklin (SIL OFL 1.1,
// scripts/fonts/OFL.txt). Do not edit; run \`npm run render-templates\`.
/* eslint-disable */
import type {GlyphSetData} from '../render/glyphs';

export const GLYPH_SETS: GlyphSetData[] = ${JSON.stringify(sets)};
`;
}
