/* eslint-disable no-bitwise -- byte-level codec code */
/**
 * Base64 without Buffer/atob/btoa (not reliably present on the device).
 * Written for an interpreter: no per-character allocations or string
 * concatenation in the loops.
 */
const ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const ENC = new Uint8Array(64);
const DEC = new Int16Array(128).fill(-1);
for (let i = 0; i < 64; i++) {
  ENC[i] = ALPHABET.charCodeAt(i);
  DEC[ALPHABET.charCodeAt(i)] = i;
}
const PAD = 61; // '='

/** Turns ASCII codes into a string a chunk at a time (argument limits). */
function asciiToString(codes: Uint8Array): string {
  const parts: string[] = [];
  for (let i = 0; i < codes.length; i += 8192) {
    parts.push(
      String.fromCharCode.apply(
        null,
        codes.subarray(i, i + 8192) as unknown as number[],
      ),
    );
  }
  return parts.join('');
}

export function encodeBase64(bytes: Uint8Array): string {
  const n = bytes.length;
  const out = new Uint8Array(Math.ceil(n / 3) * 4);
  let o = 0;
  let i = 0;
  for (; i + 2 < n; i += 3) {
    const v = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out[o++] = ENC[(v >> 18) & 63];
    out[o++] = ENC[(v >> 12) & 63];
    out[o++] = ENC[(v >> 6) & 63];
    out[o++] = ENC[v & 63];
  }
  if (i < n) {
    const b1 = i + 1 < n ? bytes[i + 1] : 0;
    const v = (bytes[i] << 16) | (b1 << 8);
    out[o++] = ENC[(v >> 18) & 63];
    out[o++] = ENC[(v >> 12) & 63];
    out[o++] = i + 1 < n ? ENC[(v >> 6) & 63] : PAD;
    out[o++] = PAD;
  }
  return asciiToString(out);
}

export function decodeBase64(text: string): Uint8Array {
  const out = new Uint8Array(Math.floor((text.length * 3) / 4));
  let o = 0;
  let acc = 0;
  let bits = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    const v = c < 128 ? DEC[c] : -1;
    if (v < 0) {
      continue; // padding, whitespace or anything else
    }
    acc = ((acc << 6) | v) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (acc >> bits) & 255;
    }
  }
  return out.subarray(0, o);
}
