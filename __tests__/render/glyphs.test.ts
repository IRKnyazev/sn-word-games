/* eslint-disable no-bitwise -- nibble unpacking, as the atlas stores it */
import {GLYPH_SETS} from '../../src/assets/glyphs.generated';
import {decodeBase64} from '../../src/render/base64';
import {GlyphLibrary, GlyphSet} from '../../src/render/glyphs';

describe('GlyphSet', () => {
  it('decodes each glyph on its own exactly as from the whole atlas', () => {
    for (const d of GLYPH_SETS) {
      const set = new GlyphSet(d);
      const all = decodeBase64(d.data);
      let off = 0;
      [...d.chars].forEach((ch, i) => {
        const [w, h, dx, dy] = d.box.slice(4 * i, 4 * i + 4);
        const rowBytes = Math.ceil(w / 2);
        const want = new Uint8Array(w * h);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const b = all[off + y * rowBytes + (x >> 1)];
            want[y * w + x] = x % 2 === 0 ? b >> 4 : b & 15;
          }
        }
        off += rowBytes * h;
        const g = set.glyph(ch);
        expect(g).not.toBeNull();
        expect({w: g!.w, h: g!.h, dx: g!.dx, dy: g!.dy}).toEqual({
          w,
          h,
          dx,
          dy,
        });
        if (!Buffer.from(g!.coverage).equals(Buffer.from(want))) {
          throw new Error(`${d.weight}/${d.size} "${ch}" differs`);
        }
      });
      expect(off).toBe(all.length);
    }
  });

  it('has no glyph for a space or a missing character', () => {
    const set = new GlyphLibrary(GLYPH_SETS).get(400, 24);
    expect(set.glyph(' ')).toBeNull();
    expect(set.glyph('一')).toBeNull();
  });
});
