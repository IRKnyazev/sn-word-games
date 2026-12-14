/**
 * Layout → pixels, on the device (M2): the same shapes src/render/svg.ts
 * turns into SVG for the development-time templates, drawn into an 8-bit
 * grey buffer. Lines and boxes follow the SVG renderer's pixel snapping;
 * text comes from the glyph atlas.
 */
import type {Point, Rect} from '../layout/geometry';
import type {Grey, PageLayout, Shape} from '../layout/types';
import type {GlyphLibrary} from './glyphs';

export class GreyCanvas {
  readonly pixels: Uint8Array;
  /**
   * changed[y] is 1 when row y may differ from row y - 1 (row 0 always). A
   * fill marks only its first row and the row after it, since it gives the
   * rows in between the same values; every other drawing call marks each
   * row it writes and the row after. A row left at 0 is the same as the one
   * above, so the PNG encoder can skip comparing them. Code that writes
   * `pixels` directly must call touchRows, or not pass this to the encoder.
   */
  readonly changed: Uint8Array;
  constructor(readonly width: number, readonly height: number) {
    this.pixels = new Uint8Array(width * height).fill(255);
    this.changed = new Uint8Array(height + 1);
    this.changed[0] = 1;
  }

  /** Marks rows [y0, y1] and the row after as possibly changed. */
  touchRows(y0: number, y1: number): void {
    const from = Math.max(0, Math.floor(y0));
    const to = Math.min(this.height, Math.ceil(y1) + 1);
    if (from <= to) {
      this.changed.fill(1, from, to + 1);
    }
  }

  /** Fills [x0, x1) × [y0, y1), clipped. */
  fill(x0: number, y0: number, x1: number, y1: number, grey: Grey): void {
    const l = Math.max(0, Math.round(x0));
    const t = Math.max(0, Math.round(y0));
    const r = Math.min(this.width, Math.round(x1));
    const b = Math.min(this.height, Math.round(y1));
    const g = clampGrey(grey);
    if (t >= b || l >= r) {
      return;
    }
    for (let y = t; y < b; y++) {
      this.pixels.fill(g, y * this.width + l, y * this.width + r);
    }
    this.changed[t] = 1;
    this.changed[b] = 1;
  }

  /** Blends `grey` over a pixel with coverage a (0..1). */
  blend(x: number, y: number, grey: Grey, a: number): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height || a <= 0) {
      return;
    }
    const i = y * this.width + x;
    this.pixels[i] = Math.round(this.pixels[i] * (1 - a) + grey * a);
    this.changed[y] = 1;
    this.changed[y + 1] = 1;
  }
}

const clampGrey = (g: Grey) => Math.max(0, Math.min(255, Math.round(g)));

/** A box with its stroke drawn inside the rect (as the SVG renderer does). */
function drawRect(
  c: GreyCanvas,
  r: Rect,
  strokeWidth: number,
  stroke: Grey | undefined,
  fill: Grey | undefined,
): void {
  if (strokeWidth > 0 && stroke !== undefined) {
    const w = strokeWidth;
    if (fill !== undefined) {
      c.fill(r.left + w, r.top + w, r.right - w, r.bottom - w, fill);
    }
    c.fill(r.left, r.top, r.right, r.top + w, stroke);
    c.fill(r.left, r.bottom - w, r.right, r.bottom, stroke);
    c.fill(r.left, r.top, r.left + w, r.bottom, stroke);
    c.fill(r.right - w, r.top, r.right, r.bottom, stroke);
    return;
  }
  c.fill(r.left, r.top, r.right, r.bottom, fill ?? 0);
}

function drawLine(c: GreyCanvas, s: Extract<Shape, {kind: 'line'}>): void {
  const w = s.width;
  const g = clampGrey(s.grey ?? 0);
  const {from, to} = s;
  if (from.y === to.y) {
    const top = w % 2 === 1 ? Math.floor(from.y) - (w - 1) / 2 : from.y - w / 2;
    c.fill(Math.min(from.x, to.x), top, Math.max(from.x, to.x), top + w, g);
    return;
  }
  if (from.x === to.x) {
    const left =
      w % 2 === 1 ? Math.floor(from.x) - (w - 1) / 2 : from.x - w / 2;
    c.fill(left, Math.min(from.y, to.y), left + w, Math.max(from.y, to.y), g);
    return;
  }
  // Diagonal (rare in templates): square dabs along the line.
  const len = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.ceil(len);
  for (let i = 0; i <= steps; i++) {
    const x = from.x + ((to.x - from.x) * i) / steps;
    const y = from.y + ((to.y - from.y) * i) / steps;
    c.fill(x - w / 2, y - w / 2, x + w / 2, y + w / 2, g);
  }
}

/** A filled disc, its edge smoothed over one pixel. */
function drawDot(c: GreyCanvas, s: Extract<Shape, {kind: 'dot'}>): void {
  const g = clampGrey(s.grey ?? 0);
  const {x: cx, y: cy} = s.at;
  const r = s.radius;
  for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r + 1); y++) {
    for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x++) {
      // Distance from the pixel's centre.
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      c.blend(x, y, g, Math.min(1, Math.max(0, r + 0.5 - d)));
    }
  }
}

/** A circle's outline `width` px wide, centred on `radius`, edges smoothed. */
function drawRing(c: GreyCanvas, s: Extract<Shape, {kind: 'ring'}>): void {
  const g = clampGrey(s.grey ?? 0);
  const {x: cx, y: cy} = s.at;
  const half = s.width / 2;
  const outer = s.radius + half + 1;
  for (let y = Math.floor(cy - outer); y <= Math.ceil(cy + outer); y++) {
    for (let x = Math.floor(cx - outer); x <= Math.ceil(cx + outer); x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const a = Math.min(1, Math.max(0, half + 0.5 - Math.abs(d - s.radius)));
      if (a <= 0 || x < 0 || y < 0 || x >= c.width || y >= c.height) {
        continue;
      }
      // Only darkens: where the ring crosses a printed number or line, the
      // darker of the two stays.
      const was = c.pixels[y * c.width + x];
      if (was * (1 - a) + g * a < was) {
        c.blend(x, y, g, a);
      }
    }
  }
}

/**
 * A pen line with round ends, its edge smoothed over one pixel (a mark
 * drawn as a picture: the Minute Cryptic tick and cross). It only darkens,
 * so where two lines meet nothing is drawn twice.
 */
export function strokeSegment(
  c: GreyCanvas,
  from: Point,
  to: Point,
  width: number,
  grey: Grey = 0,
): void {
  const g = clampGrey(grey);
  const r = width / 2;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len2 = dx * dx + dy * dy;
  const y0 = Math.max(0, Math.floor(Math.min(from.y, to.y) - r - 1));
  const y1 = Math.min(c.height - 1, Math.ceil(Math.max(from.y, to.y) + r + 1));
  const x0 = Math.max(0, Math.floor(Math.min(from.x, to.x) - r - 1));
  const x1 = Math.min(c.width - 1, Math.ceil(Math.max(from.x, to.x) + r + 1));
  c.touchRows(y0, y1);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      // Distance from the pixel's centre to the nearest point of the line.
      const px = x + 0.5 - from.x;
      const py = y + 0.5 - from.y;
      const t =
        len2 === 0 ? 0 : Math.min(1, Math.max(0, (px * dx + py * dy) / len2));
      const d = Math.hypot(px - t * dx, py - t * dy);
      const a = Math.min(1, Math.max(0, r + 0.5 - d));
      if (a > 0) {
        const i = y * c.width + x;
        const v = Math.round(255 * (1 - a) + g * a);
        if (v < c.pixels[i]) {
          c.pixels[i] = v;
        }
      }
    }
  }
}

function drawText(
  c: GreyCanvas,
  s: Extract<Shape, {kind: 'text'}>,
  glyphs: GlyphLibrary,
): void {
  const set = glyphs.get(s.weight ?? 400, s.size);
  const width = set.measure(s.text);
  let x =
    s.anchor === 'middle'
      ? s.at.x - width / 2
      : s.anchor === 'end'
      ? s.at.x - width
      : s.at.x;
  const baseline = Math.round(s.at.y);
  const grey = clampGrey(s.grey ?? 0);
  const {pixels, width: W, height: H} = c;
  for (const ch of s.text) {
    const g = ch === ' ' ? null : set.glyph(ch) ?? set.glyph('?');
    if (g) {
      const gx = Math.round(x) + g.dx;
      const gy = baseline + g.dy;
      c.touchRows(gy, gy + g.h - 1);
      // Inlined blend (hot loop on the device's interpreter).
      for (let y = 0; y < g.h; y++) {
        const py = gy + y;
        if (py < 0 || py >= H) {
          continue;
        }
        const row = py * W;
        const crow = y * g.w;
        for (let xx = 0; xx < g.w; xx++) {
          const a = g.coverage[crow + xx];
          const px = gx + xx;
          if (a === 0 || px < 0 || px >= W) {
            continue;
          }
          const i = row + px;
          pixels[i] = Math.round((pixels[i] * (15 - a) + grey * a) / 15);
        }
      }
    }
    x += set.advance(ch);
  }
}

export function drawShape(c: GreyCanvas, s: Shape, glyphs: GlyphLibrary): void {
  switch (s.kind) {
    case 'rect':
      drawRect(c, s.rect, s.strokeWidth ?? 0, s.stroke, s.fill);
      return;
    case 'line':
      drawLine(c, s);
      return;
    case 'dot':
      drawDot(c, s);
      return;
    case 'ring':
      drawRing(c, s);
      return;
    case 'text':
      drawText(c, s, glyphs);
  }
}

export function renderLayout(
  layout: PageLayout,
  glyphs: GlyphLibrary,
): GreyCanvas {
  const c = new GreyCanvas(layout.size.width, layout.size.height);
  for (const s of layout.shapes) {
    drawShape(c, s, glyphs);
  }
  return c;
}
