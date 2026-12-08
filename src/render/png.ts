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

/**
 * A whole match at distance 1 for each length 3..258: its length code,
 * extra bits and distance code 0 (five zero bits) as one value, so a match
 * is a single write of at most 18 bits.
 */
const MATCH_BITS = new Uint32Array(259);
const MATCH_LEN = new Uint8Array(259);
for (let len = 3; len <= 258; len++) {
  let i = LEN_BASE.length - 1;
  while (LEN_BASE[i] > len) {
    i--;
  }
  const sym = 257 + i;
  MATCH_BITS[len] = FIXED_CODE[sym] | ((len - LEN_BASE[i]) << FIXED_LEN[sym]);
  MATCH_LEN[len] = FIXED_LEN[sym] + LEN_EXTRA[i] + 5;
}

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
/** The signature, the IHDR chunk, then IDAT's length and type. */
const HEAD = SIGNATURE.length + 25 + 8;
const IEND = [0, 0, 0, 0, 73, 69, 78, 68, 0xae, 0x42, 0x60, 0x82];

function putU32(buf: Uint8Array, at: number, v: number): void {
  buf[at] = (v >>> 24) & 255;
  buf[at + 1] = (v >>> 16) & 255;
  buf[at + 2] = (v >>> 8) & 255;
  buf[at + 3] = v & 255;
}

function putType(buf: Uint8Array, at: number, type: string): void {
  for (let i = 0; i < 4; i++) {
    buf[at + i] = type.charCodeAt(i);
  }
}

/**
 * Encodes width×height grey pixels (0 black … 255 white) as an RGB PNG.
 * `changed` (from GreyCanvas) says which rows may differ from the row above;
 * the others aren't compared. The bytes are the same with or without it.
 */
export function encodeGreyAsRgbPng(
  pixels: Uint8Array,
  width: number,
  height: number,
  changed?: Uint8Array,
): Uint8Array {
  // The output is written straight into one buffer that grows as needed:
  // the head first, then the zlib stream, then IDAT's CRC and IEND.
  let buf = new Uint8Array(HEAD + 65536);
  let o = HEAD;
  buf[o++] = 0x78;
  buf[o++] = 0x01;
  // One deflate block with the fixed codes: BFINAL = 1, BTYPE = 01.
  let acc = 3;
  let nbits = 3;
  // The last byte written (-1 before any) and Adler-32's two sums.
  let last = -1;
  let a = 1;
  let b = 0;

  /**
   * Writes `count` bytes of `value`: one literal (unless the previous byte
   * already is `value`) and then matches at distance 1. Adler-32 is updated
   * in closed form (exact in doubles at these sizes).
   */
  const run = (value: number, count: number): void => {
    // At most a literal, a 13-bit match per 258 bytes, one shorter match or
    // two literals, and the bits still pending: well inside this margin.
    if (o + (count >> 6) + 16 > buf.length) {
      const bigger = new Uint8Array(buf.length * 2 + (count >> 6) + 16);
      bigger.set(buf.subarray(0, o));
      buf = bigger;
    }
    b = (b + count * a + (value * count * (count + 1)) / 2) % 65521;
    a = (a + count * value) % 65521;
    let left = count;
    if (last !== value) {
      acc |= FIXED_CODE[value] << nbits;
      nbits += FIXED_LEN[value];
      while (nbits >= 8) {
        buf[o++] = acc & 255;
        acc >>>= 8;
        nbits -= 8;
      }
      last = value;
      left--;
    }
    while (left >= 258) {
      acc |= MATCH_BITS[258] << nbits;
      nbits += MATCH_LEN[258];
      while (nbits >= 8) {
        buf[o++] = acc & 255;
        acc >>>= 8;
        nbits -= 8;
      }
      left -= 258;
    }
    if (left >= 3) {
      acc |= MATCH_BITS[left] << nbits;
      nbits += MATCH_LEN[left];
    } else {
      for (let k = 0; k < left; k++) {
        acc |= FIXED_CODE[value] << nbits;
        nbits += FIXED_LEN[value];
        while (nbits >= 8) {
          buf[o++] = acc & 255;
          acc >>>= 8;
          nbits -= 8;
        }
      }
    }
    while (nbits >= 8) {
      buf[o++] = acc & 255;
      acc >>>= 8;
      nbits -= 8;
    }
  };

  // Each row uses the Up filter (the first: none) and is written as runs of
  // equal filtered values; a grey pixel is three equal RGB bytes, so a run
  // of k pixels is 3k bytes. Where the row matches the one above four
  // pixels at a time (aligned rows), the zeros are counted a word at a time.
  const words =
    width % 4 === 0 && pixels.byteOffset % 4 === 0
      ? new Uint32Array(pixels.buffer, pixels.byteOffset, (width * height) >> 2)
      : null;
  const perRow = width >> 2;
  for (let y = 0; y < height; y++) {
    const off = y * width;
    const up = off - width;
    run(y > 0 ? 2 : 0, 1);
    if (y > 0 && changed && changed[y] === 0) {
      // The same as the row above: all zeros after the Up filter.
      run(0, 3 * width);
      continue;
    }
    // The run being gathered, in pixels.
    let pv = -1;
    let pc = 0;
    if (y > 0 && words) {
      const wo = off >> 2;
      const wu = wo - perRow;
      let w = 0;
      while (w < perRow) {
        if (words[wo + w] === words[wu + w]) {
          let k = w + 1;
          while (k < perRow && words[wo + k] === words[wu + k]) {
            k++;
          }
          if (pv === 0) {
            pc += (k - w) << 2;
          } else {
            if (pc > 0) {
              run(pv, 3 * pc);
            }
            pv = 0;
            pc = (k - w) << 2;
          }
          w = k;
          continue;
        }
        for (let x = w << 2, end = x + 4; x < end; x++) {
          const v = (pixels[off + x] - pixels[up + x]) & 255;
          if (v === pv) {
            pc++;
          } else {
            if (pc > 0) {
              run(pv, 3 * pc);
            }
            pv = v;
            pc = 1;
          }
        }
        w++;
      }
    } else {
      for (let x = 0; x < width; x++) {
        const v =
          y > 0 ? (pixels[off + x] - pixels[up + x]) & 255 : pixels[off + x];
        if (v === pv) {
          pc++;
        } else {
          if (pc > 0) {
            run(pv, 3 * pc);
          }
          pv = v;
          pc = 1;
        }
      }
    }
    if (pc > 0) {
      run(pv, 3 * pc);
    }
  }
  // End of block, the last bits, then Adler-32.
  acc |= FIXED_CODE[256] << nbits;
  nbits += FIXED_LEN[256];
  if (o + 16 + IEND.length > buf.length) {
    const bigger = new Uint8Array(o + 16 + IEND.length);
    bigger.set(buf.subarray(0, o));
    buf = bigger;
  }
  while (nbits > 0) {
    buf[o++] = acc & 255;
    acc >>>= 8;
    nbits -= 8;
  }
  putU32(buf, o, ((b << 16) | a) >>> 0);
  o += 4;

  // The head: signature, IHDR (8-bit, RGB, deflate, no filter method, no
  // interlace), then IDAT's length and type.
  let h = 0;
  for (const byte of SIGNATURE) {
    buf[h++] = byte;
  }
  putU32(buf, h, 13);
  putType(buf, h + 4, 'IHDR');
  putU32(buf, h + 8, width);
  putU32(buf, h + 12, height);
  buf.set([8, 2, 0, 0, 0], h + 16);
  putU32(buf, h + 21, (crc32(buf.subarray(h + 4, h + 21)) ^ 0xffffffff) >>> 0);
  h += 25;
  putU32(buf, h, o - HEAD);
  putType(buf, h + 4, 'IDAT');
  putU32(buf, o, (crc32(buf.subarray(h + 4, o)) ^ 0xffffffff) >>> 0);
  o += 4;
  buf.set(IEND, o);
  o += IEND.length;
  return buf.slice(0, o);
}

/** A short id for a PNG's bytes (CRC-32, 8 hex digits), for file names. */
export function contentId(bytes: Uint8Array): string {
  return ((crc32(bytes) ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}

/** A 10-hex-digit id for a PNG (CRC-32 and length), as template names use. */
export function contentId10(bytes: Uint8Array): string {
  return contentId(bytes) + (bytes.length % 256).toString(16).padStart(2, '0');
}
