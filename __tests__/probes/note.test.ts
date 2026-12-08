import {WORDLE_TILES} from '../../src/assets/templates.generated';
import {ensurePng} from '../../src/probes/note';
import {testContext} from '../helpers/fakes';

describe('ensurePng', () => {
  const png = Object.values(WORDLE_TILES)[0];

  it('writes a picture to MyStyle/SupernotePuzzles, named by id and sha', async () => {
    const ctx = testContext();
    const path = await ensurePng(ctx, png);
    expect(path).toBe(
      `/storage/emulated/0/MyStyle/SupernotePuzzles/${png.id}-${png.sha}.png`,
    );
    expect(ctx.files.mkdir).toHaveBeenCalledWith(
      '/storage/emulated/0/MyStyle/SupernotePuzzles',
    );
    expect(ctx.files.writeBase64).toHaveBeenCalledWith(path, png.base64);
  });

  it("doesn't rewrite a picture that is already there", async () => {
    const ctx = testContext();
    await ensurePng(ctx, png);
    (ctx.files.writeBase64 as jest.Mock).mockClear();
    await ensurePng(ctx, png);
    expect(ctx.files.writeBase64).not.toHaveBeenCalled();
  });
});
