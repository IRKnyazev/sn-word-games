import {PNG} from 'pngjs';
import {drawSampleOnDevice} from '../../src/probes/p9';
import {fail, fakeSdk, testContext} from '../helpers/fakes';

describe('P9: draw the sample Mini on the device', () => {
  it('writes a real 1920×2560 PNG template, creates the note and opens it', async () => {
    const sdk = fakeSdk();
    const ctx = testContext(sdk);
    const msg = await drawSampleOnDevice(ctx);
    const [[params]] = (sdk.createNote as jest.Mock).mock.calls;
    expect(params.notePath).toMatch(
      /\/Note\/SupernotePuzzles\/Render test \d{8}-\d{6}\.note$/,
    );
    expect(params.template).toMatch(
      /\/MyStyle\/SupernotePuzzles\/render-test-\d{8}-\d{6}\.png$/,
    );
    const b64 = (ctx.files as any).written.get(params.template) as string;
    const img = PNG.sync.read(Buffer.from(b64, 'base64'));
    expect([img.width, img.height]).toEqual([1920, 2560]);
    expect(sdk.openNote).toHaveBeenCalledWith(params.notePath, 0);
    expect(msg).toMatch(/Drawn in \d+ ms, PNG made in \d+ ms \(\d+ KB\)/);
    expect(ctx.lines().join('\n')).toMatch(/drawn on the device/);
  });

  it('asks for an open note on 102', async () => {
    const sdk = fakeSdk({createNote: async () => fail(102)});
    const msg = await drawSampleOnDevice(testContext(sdk));
    expect(msg).toMatch(/Open any note first/);
    expect(sdk.openNote).not.toHaveBeenCalled();
  });
});
