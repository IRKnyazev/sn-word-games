/* eslint-disable no-bitwise -- byte-level codec code */
/**
 * Grey pixels → an 8-bit RGB PNG (colour type 2, the format the Manta takes
 * as a page template), in pure TypeScript for the device.
 *
 * Each row uses PNG's "Up" filter, so a row like the one above becomes
 * zeros. The zlib stream is one deflate block with the fixed Huffman codes;
 * a row is written as runs of equal grey values (each a literal and repeats
 * at distance 1), with Adler-32 in closed form, so the work is per run, not
 * per byte: fast on the device's interpreter for pages that are mostly
 * white. Memory stays near the size of the output.
 */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array, crc = 0xffffffff): number {
  let c = crc;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  }
  return c;
}

class ByteSink {
  private chunks: Uint8Array[] = [];
  private cur = new Uint8Array(65536);
  private n = 0;
  length = 0;
  push(b: number): void {
    if (this.n === this.cur.length) {
      this.chunks.push(this.cur);
      this.cur = new Uint8Array(65536);
      this.n = 0;
    }
    this.cur[this.n++] = b;
    this.length++;
  }
  bytes(): Uint8Array {
    const out = new Uint8Array(this.length);
    let o = 0;
    for (const c of this.chunks) {
      out.set(c, o);
      o += c.length;
    }
    out.set(this.cur.subarray(0, this.n), o);
    return out;
  }
}

class BitWriter {
  private acc = 0;
  private n = 0;
  constructor(readonly sink: ByteSink) {}
  /** Writes `count` (at most 24) bits of `value`, least significant first. */
  bits(value: number, count: number): void {
    this.acc |= value << this.n;
    this.n += count;
    while (this.n >= 8) {
      this.sink.push(this.acc & 255);
      this.acc >>>= 8;
      this.n -= 8;
    }
  }
  flush(): void {
    if (this.n > 0) {
      this.sink.push(this.acc & 255);
      this.acc = 0;
      this.n = 0;
    }
  }
}

/** Fixed Huffman literal/length codes, bit-reversed for LSB-first writing. */
const FIXED_CODE = new Uint16Array(288);
const FIXED_LEN = new Uint8Array(288);
for (let sym = 0; sym < 288; sym++) {
  const code =
    sym <= 143
      ? 0x30 + sym
      : sym <= 255
      ? 0x190 + sym - 144
      : sym <= 279
      ? sym - 256
      : 0xc0 + sym - 280;
  const len = sym <= 143 ? 8 : sym <= 255 ? 9 : sym <= 279 ? 7 : 8;
  let r = 0;
  for (let k = 0; k < len; k++) {
    r = (r << 1) | ((code >>> k) & 1);
  }
  FIXED_CODE[sym] = r;
  FIXED_LEN[sym] = len;
}

const LEN_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67,
  83, 99, 115, 131, 163, 195, 227, 258,
];
const LEN_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5,
  5, 5, 0,
];

/** Fixed-Huffman deflate of byte runs (matches at distance 1 only). */
class RunDeflater {
  private readonly w: BitWriter;
  // The last byte written; -1 before any.
  private h2 = -1;
  private a = 1;
  private b = 0;
  constructor(sink: ByteSink) {
    this.w = new BitWriter(sink);
    this.w.bits(1, 1); // BFINAL
    this.w.bits(1, 2); // BTYPE = fixed Huffman
  }

  private literalOrLength(sym: number): void {
    this.w.bits(FIXED_CODE[sym], FIXED_LEN[sym]);
  }

  private match(length: number): void {
    let i = LEN_BASE.length - 1;
    while (LEN_BASE[i] > length) {
      i--;
    }
    this.literalOrLength(257 + i);
    this.w.bits(length - LEN_BASE[i], LEN_EXTRA[i]);
    this.w.bits(0, 5); // distance code 0: distance 1, no extra bits
  }

  /** Emits `count` copies of the previous byte (at distance 1). */
  private repeat(count: number): void {
    let left = count;
    while (left >= 3) {
      const m = Math.min(258, left);
      this.match(m);
      left -= m;
    }
    for (let k = 0; k < left; k++) {
      this.literalOrLength(this.h2);
    }
  }

  /**
   * Writes `count` bytes of `value`: one literal (unless the previous byte
   * already is `value`) and then repeats at distance 1. Adler-32 is updated
   * in closed form (exact in doubles at these sizes).
   */
  writeRun(value: number, count: number): void {
    if (count <= 0) {
      return;
    }
    this.b =
      (this.b + count * this.a + (value * count * (count + 1)) / 2) % 65521;
    this.a = (this.a + count * value) % 65521;
    let left = count;
    if (this.h2 !== value) {
      this.literalOrLength(value);
      this.h2 = value;
      left--;
    }
    this.repeat(left);
  }

  finish(): number {
    this.literalOrLength(256); // end of block
    this.w.flush();
    return ((this.b << 16) | this.a) >>> 0;
  }
}

function u32(sink: ByteSink, v: number): void {
  sink.push((v >>> 24) & 255);
  sink.push((v >>> 16) & 255);
  sink.push((v >>> 8) & 255);
  sink.push(v & 255);
}

function chunk(out: ByteSink, type: string, data: Uint8Array): void {
  u32(out, data.length);
  const head = new Uint8Array(4 + data.length);
  for (let i = 0; i < 4; i++) {
    head[i] = type.charCodeAt(i);
  }
  head.set(data, 4);
  for (const b of head) {
    out.push(b);
  }
  u32(out, (crc32(head) ^ 0xffffffff) >>> 0);
}

/** Compares two rows, four pixels at a time when they are aligned. */
function sameRow(
  px: Uint8Array,
  words: Uint32Array | null,
  a: number,
  b: number,
  width: number,
): boolean {
  if (words) {
    const wa = a >> 2;
    const wb = b >> 2;
    const n = width >> 2;
    for (let x = 0; x < n; x++) {
      if (words[wa + x] !== words[wb + x]) {
        return false;
      }
    }
    return true;
  }
  for (let x = 0; x < width; x++) {
    if (px[a + x] !== px[b + x]) {
      return false;
    }
  }
  return true;
}

/** Encodes width×height grey pixels (0 black … 255 white) as an RGB PNG. */
export function encodeGreyAsRgbPng(
  pixels: Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  const z = new ByteSink();
  z.push(0x78);
  z.push(0x01);
  const d = new RunDeflater(z);
  const words =
    width % 4 === 0 && pixels.byteOffset % 4 === 0
      ? new Uint32Array(pixels.buffer, pixels.byteOffset, (width * height) >> 2)
      : null;
  for (let y = 0; y < height; y++) {
    const off = y * width;
    if (y > 0 && sameRow(pixels, words, off - width, off, width)) {
      // Up filter of an identical row: the filter byte, then all zeros.
      d.writeRun(2, 1);
      d.writeRun(0, width * 3);
      continue;
    }
    // Filter byte, then the row as runs of equal grey values; each grey
    // pixel is three equal RGB bytes, so a run of k pixels is 3k bytes.
    const up = y > 0;
    d.writeRun(up ? 2 : 0, 1);
    let x = 0;
    while (x < width) {
      const v = up
        ? (pixels[off + x] - pixels[off - width + x]) & 255
        : pixels[off + x];
      let k = 1;
      while (
        x + k < width &&
        (up
          ? (pixels[off + x + k] - pixels[off - width + x + k]) & 255
          : pixels[off + x + k]) === v
      ) {
        k++;
      }
      d.writeRun(v, 3 * k);
      x += k;
    }
  }
  u32(z, d.finish());

  const out = new ByteSink();
  for (const b of [137, 80, 78, 71, 13, 10, 26, 10]) {
    out.push(b);
  }
  const ihdr = new ByteSink();
  u32(ihdr, width);
  u32(ihdr, height);
  for (const b of [8, 2, 0, 0, 0]) {
    ihdr.push(b); // 8-bit, RGB, deflate, no filter method, no interlace
  }
  chunk(out, 'IHDR', ihdr.bytes());
  chunk(out, 'IDAT', z.bytes());
  chunk(out, 'IEND', new Uint8Array(0));
  return out.bytes();
}

/** A short id for a PNG's bytes (CRC-32, 8 hex digits), for file names. */
export function contentId(bytes: Uint8Array): string {
  return ((crc32(bytes) ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}

/** A 10-hex-digit id for a PNG (CRC-32 and length), as template names use. */
export function contentId10(bytes: Uint8Array): string {
  return contentId(bytes) + (bytes.length % 256).toString(16).padStart(2, '0');
}
