import {
  askFileAccess,
  OPEN_PUZZLES_FIRST,
  runProbe,
  writeLogSnapshot,
} from '../../src/probes/runner';
import {PERMISSION} from '../../src/sdk/types';
import {fakeSdk, ok, testContext} from '../helpers/fakes';

describe('runProbe', () => {
  it('runs, logs a section and flushes', async () => {
    const ctx = testContext();
    const sink = {append: jest.fn(async () => undefined)};
    ctx.log.setSink(sink);
    const r = await runProbe(ctx, 'X', [], async () => 'done!');
    expect(r).toEqual({ok: true, summary: 'done!'});
    expect(sink.append).toHaveBeenCalled();
    expect(ctx.state.busy).toBeNull();
  });

  it('can keep the returned text out of the log', async () => {
    const ctx = testContext();
    const r = await runProbe(ctx, 'X', [], async () => 'Read: QWXYZ.', {
      logSummary: false,
    });
    expect(r).toEqual({ok: true, summary: 'Read: QWXYZ.'});
    const log = ctx.lines().join('\n');
    expect(log).toMatch(/\[X\] done \(dialog text not logged\)/);
    expect(log).not.toContain('QWXYZ');
  });

  it('with the text kept out, logs only the name of a failure', async () => {
    const ctx = testContext();
    const r = await runProbe(
      ctx,
      'X',
      [],
      async () => {
        throw new RangeError('read QWXYZ');
      },
      {logSummary: false},
    );
    expect(r.ok).toBe(false);
    const log = ctx.lines().join('\n');
    expect(log).toMatch(/\[X\] failed: RangeError/);
    expect(log).not.toContain('QWXYZ');
  });

  it('from a page button, never waits on a permission prompt', async () => {
    const sdk = fakeSdk({hasPermission: async () => ok(0)});
    const ctx = testContext(sdk);
    const r = await runProbe(ctx, 'X', [PERMISSION.read], async () => 'x', {
      ask: false,
    });
    expect(r).toEqual({ok: false, summary: OPEN_PUZZLES_FIRST});
    expect(sdk.requestPermission).not.toHaveBeenCalled();
  });

  it('asks for missing file and network access when the view opens, and only then', async () => {
    const granted = fakeSdk();
    await askFileAccess(testContext(granted));
    expect(granted.requestPermission).not.toHaveBeenCalled();

    const reset = fakeSdk({hasPermission: async () => ok(0)});
    await askFileAccess(testContext(reset));
    expect(reset.requestPermission.mock.calls.map(c => c[0])).toEqual([
      PERMISSION.write,
      PERMISSION.read,
      PERMISSION.internet,
    ]);
  });

  it('attaches the log file only after write permission is granted', async () => {
    const sdk = fakeSdk({
      hasPermission: async () => ok(0),
      requestPermission: async () => ok(0),
    });
    const ctx = testContext(sdk);
    const r = await runProbe(ctx, 'X', [], async () => 'x');
    expect(r.ok).toBe(false);
    expect(ctx.log.hasSink()).toBe(false);

    const granted = testContext();
    await runProbe(granted, 'Y', [], async () => 'y');
    expect(granted.log.hasSink()).toBe(true);
  });

  it("a stale run's end() doesn't release a newer claim", () => {
    const ctx = testContext();
    const old = ctx.state.tryBegin('old', 0)!;
    const fresh = ctx.state.tryBegin('new', 10 * 60 * 1000)!;
    ctx.state.end(old);
    expect(ctx.state.busy?.token).toBe(fresh);
  });

  it('refuses a second run while one is in progress', async () => {
    const ctx = testContext();
    let release!: () => void;
    const first = runProbe(
      ctx,
      'slow',
      [],
      () => new Promise(res => (release = () => res('ok'))),
    );
    await new Promise<void>(r => setImmediate(() => r()));
    const second = await runProbe(ctx, 'other', [], async () => 'never');
    expect(second.ok).toBe(false);
    expect(second.summary).toMatch(/Busy with slow/);
    release();
    await first;
  });

  it('stops when a permission is refused', async () => {
    const sdk = fakeSdk({
      hasPermission: async () => ok(0),
      requestPermission: async () => ok(-1),
    });
    const fn = jest.fn(async () => 'x');
    const r = await runProbe(testContext(sdk), 'P5', [PERMISSION.internet], fn);
    expect(r.ok).toBe(false);
    expect(fn).not.toHaveBeenCalled();
  });

  it('reports exceptions and frees the busy flag', async () => {
    const ctx = testContext();
    const r = await runProbe(ctx, 'X', [], async () => {
      throw new Error('kaput');
    });
    expect(r).toEqual({ok: false, summary: 'Failed: Error: kaput'});
    expect(ctx.state.busy).toBeNull();
  });
});

describe('writeLogSnapshot', () => {
  const DIR = '/storage/emulated/0/Document/SupernotePuzzles';

  it("writes the whole session's log to a new file and deletes older copies", async () => {
    let t = new Date(2026, 11, 8, 22, 40, 18).getTime();
    const ctx = {...testContext(), now: () => t};
    const files = ctx.files as any;
    files.written.set(`${DIR}/log-latest.txt`, 'old');
    files.written.set(`${DIR}/log.txt`, 'appended');
    files.written.set(`${DIR}/nyt-s.txt`, 'kept');
    ctx.log.info('t', 'first line');
    ctx.log.info('t', 'second line');
    const first = await writeLogSnapshot(ctx);
    expect(first).toEqual({
      path: `${DIR}/log-session-2026-12-08-224018.txt`,
      lines: 2,
      lastTime: '10:15:00',
    });
    const text = files.written.get(first!.path) as string;
    expect(text).toMatch(/first line[\s\S]*second line\n$/);
    expect(files.written.has(`${DIR}/log-latest.txt`)).toBe(false);
    expect(files.written.has(`${DIR}/log.txt`)).toBe(true);
    expect(files.written.has(`${DIR}/nyt-s.txt`)).toBe(true);

    t += 65_000;
    ctx.log.info('t', 'third line');
    const second = await writeLogSnapshot(ctx);
    expect(second!.path).toBe(`${DIR}/log-session-2026-12-08-224123.txt`);
    expect(second!.lines).toBe(3);
    expect(files.written.has(first!.path)).toBe(false);
    const again = files.written.get(second!.path) as string;
    expect(again.match(/first line/g)).toHaveLength(1);
    expect(again).toMatch(/third line/);
  });

  it('keeps the new copy when the old ones cannot be listed', async () => {
    const ctx = testContext();
    (ctx.files as any).list = jest.fn(async () => {
      throw new Error('denied');
    });
    ctx.log.info('t', 'a line');
    const r = await writeLogSnapshot(ctx);
    expect(r?.lines).toBe(1);
    expect((ctx.files as any).written.has(r!.path)).toBe(true);
    expect(ctx.log.tail(1)[0]).toMatch(/couldn't tidy old log copies/);
  });

  it('returns null when the file cannot be written', async () => {
    const ctx = testContext();
    (ctx.files as any).writeUtf8 = jest.fn(async () => {
      throw new Error('full');
    });
    expect(await writeLogSnapshot(ctx)).toBeNull();
  });
});
