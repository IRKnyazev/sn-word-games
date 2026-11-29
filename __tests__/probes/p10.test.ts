import {TILE_TEST} from '../../src/assets/templates.generated';
import {TILE_KINDS, tileTestLayout} from '../../src/layout/tiletest';
import {
  makeTileTestPage,
  shadeTileTest,
  tileTestNotePath,
} from '../../src/probes/p10';
import {fail, fakeSdk, ok, testContext} from '../helpers/fakes';
import {PNG} from 'pngjs';

const NOTE = tileTestNotePath('/storage/emulated/0');

describe('P10 tile test', () => {
  it('makes the tile test note and opens it', async () => {
    const sdk = fakeSdk();
    const ctx = testContext(sdk);
    expect(await makeTileTestPage(ctx)).toMatch(/Write one big letter/);
    expect((sdk.createNote as jest.Mock).mock.calls[0][0].notePath).toBe(NOTE);
    expect(sdk.openNote).toHaveBeenCalledWith(NOTE, 0);
  });

  it('asks for an open note on 102', async () => {
    const sdk = fakeSdk({createNote: async () => fail(102)});
    expect(await makeTileTestPage(testContext(sdk))).toMatch(
      /Open any note first/,
    );
  });

  it('inserts the four tiles into the squares in one call', async () => {
    const sdk = fakeSdk({
      getCurrentFilePath: async () => ok(NOTE),
      createPictureElement: async (_p: string, rect: unknown) =>
        ok({uuid: `pic-${JSON.stringify(rect)}`, type: 200}),
    });
    const ctx = testContext(sdk);
    expect(await shadeTileTest(ctx)).toMatch(
      /Which letters can you still read/,
    );
    const rects = (sdk.createPictureElement as jest.Mock).mock.calls.map(
      c => c[1],
    );
    const {inner} = tileTestLayout();
    expect(rects).toEqual(TILE_KINDS.map(k => inner[k]));
    expect(sdk.insertPageElements).toHaveBeenCalledTimes(1);
    expect((sdk.insertPageElements as jest.Mock).mock.calls[0][0]).toHaveLength(
      4,
    );
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
  });

  it('refuses any other note', async () => {
    const sdk = fakeSdk({getCurrentFilePath: async () => ok('/x/Diary.note')});
    expect(await shadeTileTest(testContext(sdk))).toMatch(
      /Open the "Tile test" note/,
    );
    expect(sdk.insertPageElements).not.toHaveBeenCalled();
  });

  it('makes solid tiles in the P6 greys and see-through tiles that show the same greys on white', () => {
    const px = (kind: string) =>
      PNG.sync.read(Buffer.from(TILE_TEST.tiles[kind].base64, 'base64')).data;
    expect([...px('solid-light').subarray(0, 4)]).toEqual([
      0xc9, 0xc9, 0xc9, 255,
    ]);
    expect([...px('solid-dark').subarray(0, 4)]).toEqual([
      0x9d, 0x9d, 0x9d, 255,
    ]);
    const clear = px('clear-dark');
    const a = clear[3] / 255;
    expect([clear[0], clear[1], clear[2]]).toEqual([0, 0, 0]);
    expect(Math.round(255 * (1 - a))).toBe(0x9d);
  });
});
