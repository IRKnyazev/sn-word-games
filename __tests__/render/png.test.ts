import {PNG} from 'pngjs';
import {crc32, encodeGreyAsRgbPng} from '../../src/render/png';
import {decodeBase64, encodeBase64} from '../../src/render/base64';

const decode = (bytes: Uint8Array) => PNG.sync.read(Buffer.from(bytes));

function roundTrip(pixels: Uint8Array, w: number, h: number) {
  const img = decode(encodeGreyAsRgbPng(pixels, w, h));
  expect(img.width).toBe(w);
  expect(img.height).toBe(h);
  for (let i = 0; i < w * h; i++) {
    expect([img.data[4 * i], img.data[4 * i + 1], img.data[4 * i + 2]]).toEqual(
      [pixels[i], pixels[i], pixels[i]],
    );
  }
}

describe('encodeGreyAsRgbPng', () => {
  it('round-trips a gradient, random noise and long runs exactly', () => {
    const w = 37;
    const h = 23;
    const grad = new Uint8Array(w * h).map((_, i) => (i * 7) % 256);
    roundTrip(grad, w, h);
    let seed = 42;
    const noise = new Uint8Array(w * h).map(() => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % 256;
    });
    roundTrip(noise, w, h);
    const runs = new Uint8Array(400 * 5).fill(255);
    runs.fill(0, 400 * 2, 400 * 3);
    roundTrip(runs, 400, 5);
  });

  it('round-trips repeated rows at every width from 1 to 300 (all run lengths)', () => {
    for (let w = 1; w <= 300; w++) {
      const px = new Uint8Array(w * 4).fill(200);
      px[0] = 10; // first row differs from the rest
      px.fill(30, w * 3, w * 3 + Math.ceil(w / 2)); // last row half dark
      const img = decode(encodeGreyAsRgbPng(px, w, 4));
      for (let i = 0; i < w * 4; i++) {
        if (img.data[4 * i] !== px[i]) {
          throw new Error(
            `width ${w}: pixel ${i} is ${img.data[4 * i]}, not ${px[i]}`,
          );
        }
      }
    }
  });

  it('keeps a blank page small', () => {
    const png = encodeGreyAsRgbPng(
      new Uint8Array(1920 * 2560).fill(255),
      1920,
      2560,
    );
    expect(png.length).toBeLessThan(160 * 1024);
    expect(decode(png).data[0]).toBe(255);
  });

  it('computes the standard CRC-32', () => {
    const bytes = new TextEncoder().encode('123456789');
    // eslint-disable-next-line no-bitwise -- the CRC's final XOR
    expect((crc32(bytes) ^ 0xffffffff) >>> 0).toBe(0xcbf43926);
  });
});

describe('base64', () => {
  it('matches Node for every padding length', () => {
    for (let n = 0; n < 40; n++) {
      const bytes = new Uint8Array(n).map((_, i) => (i * 37 + n) % 256);
      const b64 = encodeBase64(bytes);
      expect(b64).toBe(Buffer.from(bytes).toString('base64'));
      expect([...decodeBase64(b64)]).toEqual([...bytes]);
    }
  });
});
