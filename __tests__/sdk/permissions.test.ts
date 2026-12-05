import {Logger} from '../../src/diag/logger';
import {ensurePermission, isGranted} from '../../src/sdk/permissions';
import {PERMISSION} from '../../src/sdk/types';
import {fail, fakeSdk, ok} from '../helpers/fakes';

const log = () => new Logger({echo: null});

describe('ensurePermission', () => {
  it('treats 1 (this time) and 2 (always) as granted', () => {
    expect([-1, 0, 1, 2].map(isGranted)).toEqual([false, false, true, true]);
  });

  it("doesn't ask when already granted", async () => {
    const sdk = fakeSdk();
    expect(
      await ensurePermission(sdk as never, PERMISSION.read, 'why', log()),
    ).toBe(true);
    expect(sdk.requestPermission).not.toHaveBeenCalled();
  });

  it('asks when not granted and reports the answer', async () => {
    const sdk = fakeSdk({
      hasPermission: async () => ok(0),
      requestPermission: async () => ok(0),
    });
    expect(
      await ensurePermission(sdk as never, PERMISSION.internet, 'why', log()),
    ).toBe(false);
    expect(sdk.requestPermission).toHaveBeenCalledWith(
      PERMISSION.internet,
      'why',
    );
  });

  it('carries on when the firmware has no permission API', async () => {
    const sdk = fakeSdk({
      hasPermission: async () => fail(100, 'not a function'),
    });
    expect(
      await ensurePermission(sdk as never, PERMISSION.write, 'why', log()),
    ).toBe(true);
  });
});

describe('one prompt per permission at a time', () => {
  it('a second ask while the first prompt is open waits for its answer', async () => {
    let answer: (v: unknown) => void = () => undefined;
    const sdk = fakeSdk({
      hasPermission: async () => ok(0),
      requestPermission: () =>
        new Promise(r => {
          answer = r;
        }),
    });
    const l = log();
    const a = ensurePermission(sdk as any, PERMISSION.write, 'why', l);
    const b = ensurePermission(sdk as any, PERMISSION.write, 'why', l);
    await Promise.resolve();
    await Promise.resolve();
    answer(ok(2));
    expect(await Promise.all([a, b])).toEqual([true, true]);
    expect(sdk.requestPermission).toHaveBeenCalledTimes(1);
  });
});
