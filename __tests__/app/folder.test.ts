import {openPuzzlesFolder} from '../../src/app/folder';
import {fail, fakeSdk, testContext} from '../helpers/fakes';

const ROOT = '/storage/emulated/0';
const DAILY = `${ROOT}/Document/Games/Daily Puzzles`;

function setup(existing: string[], extra = {}) {
  const sdk = fakeSdk(extra);
  const ctx = testContext(sdk);
  for (const p of existing) {
    (ctx.files as any).written.set(p, '');
  }
  return {sdk, ctx};
}

describe('Open puzzles folder (owner, 2026-12-10)', () => {
  it('closes the view, then shows Daily Puzzles in the file manager', async () => {
    const {sdk, ctx} = setup([DAILY]);
    expect(await openPuzzlesFolder(ctx)).toBe('');
    expect(sdk.openFolder).toHaveBeenCalledWith(DAILY);
    expect(sdk.closePluginView.mock.invocationCallOrder[0]).toBeLessThan(
      sdk.openFolder.mock.invocationCallOrder[0],
    );
    expect(ctx.lines().join('\n')).toMatch(
      /open Document\/Games\/Daily Puzzles: ok/,
    );
  });

  it('the Games folder when no day has been played since the move', async () => {
    const {sdk, ctx} = setup([`${ROOT}/Document/Games`]);
    await openPuzzlesFolder(ctx);
    expect(sdk.openFolder).toHaveBeenCalledWith(`${ROOT}/Document/Games`);
  });

  it('says so in the view when there are no puzzles yet', async () => {
    const {sdk, ctx} = setup([]);
    expect(await openPuzzlesFolder(ctx)).toMatch(/No puzzles yet/);
    expect(sdk.closePluginView).not.toHaveBeenCalled();
    expect(sdk.openFolder).not.toHaveBeenCalled();
  });

  it("says where the folder is, over the page, when it can't be opened", async () => {
    const {sdk, ctx} = setup([DAILY], {
      openFolder: async () => fail(0, 'returned false'),
    });
    const text = await openPuzzlesFolder(ctx);
    expect(text).toMatch(/Document\/Games\/Daily Puzzles/);
    expect(sdk.showDialog).toHaveBeenCalledWith(text, false);
  });
});
