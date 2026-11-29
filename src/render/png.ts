/* eslint-disable no-bitwise -- byte-level codec code */
/**
 * Grey pixels → an 8-bit RGB PNG (colour type 2, the format the Manta takes
 * as a page template), in pure TypeScript for the device.
 *
 * Each row uses PNG's "Up" filter, so a row like the one above becomes
 * zeros. The zlib stream is one deflate block with the fixed Huffman codes,
 * and matches only at distance 1 or 3 (a run of one byte, or of one RGB
 * pixel): small and fast for pages that are mostly white. Rows are encoded
 * one at a time, so memory stays near the size of the output.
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
  private bit = 0;
  private acc = 0;
  constructor(readonly sink: ByteSink) {}
  /** Writes `count` bits of `value`, least significant first. */
  bits(value: number, count: number): void {
    for (let i = 0; i < count; i++) {
      this.acc |= ((value >>> i) & 1) << this.bit;
      if (++this.bit === 8) {
        this.sink.push(this.acc);
        this.acc = 0;
        this.bit = 0;
      }
    }
  }
  /** Writes a Huffman code, most significant bit first. */
  code(code: number, length: number): void {
    for (let i = length - 1; i >= 0; i--) {
      this.bits((code >>> i) & 1, 1);
    }
  }
  flush(): void {
    if (this.bit > 0) {
      this.sink.push(this.acc);
      this.acc = 0;
      this.bit = 0;
    }
  }
}

const LEN_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67,
  83, 99, 115, 131, 163, 195, 227, 258,
];
const LEN_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5,
  5, 5, 0,
];

/** Fixed-Huffman deflate with run matches at distance 1 and 3. */
class RunDeflater {
  private readonly w: BitWriter;
  // The last three bytes written (h2 most recent); -1 before any.
  private h0 = -1;
  private h1 = -1;
  private h2 = -1;
  private a = 1;
  private b = 0;
  constructor(sink: ByteSink) {
    this.w = new BitWriter(sink);
    this.w.bits(1, 1); // BFINAL
    this.w.bits(1, 2); // BTYPE = fixed Huffman
  }

  private literalOrLength(sym: number): void {
    if (sym <= 143) {
      this.w.code(0x30 + sym, 8);
    } else if (sym <= 255) {
      this.w.code(0x190 + sym - 144, 9);
    } else if (sym <= 279) {
      this.w.code(sym - 256, 7);
    } else {
      this.w.code(0xc0 + sym - 280, 8);
    }
  }

  private match(length: number, distance: 1 | 3): void {
    let i = LEN_BASE.length - 1;
    while (LEN_BASE[i] > length) {
      i--;
    }
    this.literalOrLength(257 + i);
    this.w.bits(length - LEN_BASE[i], LEN_EXTRA[i]);
    this.w.code(distance === 1 ? 0 : 2, 5); // distance codes 0 and 2, no extra bits
  }

  /** Emits `count` copies of the previous byte (at distance 1). */
  private repeat(count: number): void {
    let left = count;
    while (left >= 3) {
      const m = Math.min(258, left);
      this.match(m, 1);
      left -= m;
    }
    for (let k = 0; k < left; k++) {
      this.literalOrLength(this.h2);
    }
  }

  /** One byte, then `zeros` zero bytes: a PNG row equal to the row above. */
  writeFilteredZeroRow(filter: number, zeros: number): void {
    this.a = (this.a + filter) % 65521;
    this.b = (this.b + this.a) % 65521;
    this.b = (this.b + (((zeros % 65521) * this.a) % 65521)) % 65521;
    this.literalOrLength(filter);
    if (zeros === 0) {
      this.h0 = this.h1;
      this.h1 = this.h2;
      this.h2 = filter;
      return;
    }
    this.literalOrLength(0);
    // Last three bytes so far: (previous last), filter, 0.
    this.h0 = this.h2;
    this.h1 = filter;
    this.h2 = 0;
    this.repeat(zeros - 1);
    if (zeros >= 2) {
      this.h0 = zeros >= 3 ? 0 : filter;
      this.h1 = 0;
    }
  }

  /** Compresses one chunk; matches may reach back into earlier chunks. */
  write(data: Uint8Array): void {
    const n = data.length;
    let a = this.a;
    let b = this.b;
    for (let i = 0; i < n; ) {
      const end = Math.min(i + 5552, n);
      for (; i < end; i++) {
        a += data[i];
        b += a;
      }
      a %= 65521;
      b %= 65521;
    }
    this.a = a;
    this.b = b;

    const h0 = this.h0;
    const h1 = this.h1;
    const h2 = this.h2;
    let p = 0;
    while (p < n) {
      let best = 0;
      let dist: 1 | 3 = 1;
      const prev1 = p >= 1 ? data[p - 1] : h2;
      if (prev1 >= 0 && data[p] === prev1) {
        let m = 1;
        while (m < 258 && p + m < n && data[p + m] === data[p + m - 1]) {
          m++;
        }
        best = m;
      }
      if (best < 258) {
        let m = 0;
        while (m < 258 && p + m < n) {
          const k = p + m - 3;
          const ref = k >= 0 ? data[k] : k === -3 ? h0 : k === -2 ? h1 : h2;
          if (ref < 0 || data[p + m] !== ref) {
            break;
          }
          m++;
        }
        if (m > best) {
          best = m;
          dist = 3;
        }
      }
      if (best >= 3) {
        this.match(best, dist);
        p += best;
      } else {
        this.literalOrLength(data[p]);
        p++;
      }
    }
    const at = (k: number) =>
      k >= 0 ? data[k] : k === -3 ? h0 : k === -2 ? h1 : h2;
    this.h0 = at(n - 3);
    this.h1 = at(n - 2);
    this.h2 = at(n - 1);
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

function sameRow(px: Uint8Array, a: number, b: number, width: number): boolean {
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
  const rowLen = 1 + width * 3;
  const row = new Uint8Array(rowLen);
  for (let y = 0; y < height; y++) {
    const off = y * width;
    if (y > 0 && sameRow(pixels, off - width, off, width)) {
      // Up filter of an identical row: all zeros.
      d.writeFilteredZeroRow(2, rowLen - 1);
      continue;
    }
    if (y === 0) {
      row[0] = 0; // None
      for (let x = 0; x < width; x++) {
        const g = pixels[off + x];
        row[1 + 3 * x] = g;
        row[2 + 3 * x] = g;
        row[3 + 3 * x] = g;
      }
    } else {
      row[0] = 2; // Up
      for (let x = 0; x < width; x++) {
        const v = (pixels[off + x] - pixels[off - width + x]) & 255;
        row[1 + 3 * x] = v;
        row[2 + 3 * x] = v;
        row[3 + 3 * x] = v;
      }
    }
    d.write(row);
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
