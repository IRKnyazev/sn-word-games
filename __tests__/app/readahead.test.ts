import {checkPuzzle} from '../../src/app/mini';
import {createReadAhead, LOOK_EVERY_MS} from '../../src/app/readahead';
import {miniLayout} from '../../src/layout/mini';
import {clearReadingCache} from '../../src/recognise/cache';
import {SAMPLE_MINI} from '../../src/puzzles/sample';
import {runProbe} from '../../src/probes/runner';
import type {ElementLike} from '../../src/sdk/types';
import {fakeSdk, ok, strokeIn, testContext} from '../helpers/fakes';

type Tagged = ElementLike & {tag?: string};

const NOTE = '/storage/emulated/0/Note/SupernotePuzzles/Mini - sample-1.note';
const layout = miniLayout(SAMPLE_MINI);
const cellOf = (id: string) => layout.page.cells.find(c => c.id === id)!;

/** Ink in these squares: one stroke each, tagged with its answer letter. */
const inkIn = (ids: string[]): Tagged[] =>
  ids.map(id => strokeIn(cellOf(id).rect, {tag: cellOf(id).expected}));
const row = (r: number) =>
  layout.page.cells.filter(c => c.id.startsWith(`${r}-`)).map(c => c.id);

/** A pen lift in the middle of a square (or anywhere, with `at`). */
const lift = (id: string, tool = 2) => {
  const r = cellOf(id).rect;
  return {
    action: 1,
    x: (r.left + r.right) / 2,
    y: (r.top + r.bottom) / 2,
    toolType: tool,
  };
};

const byTags = async (els: Tagged[]) => ok(els.map(e => e.tag ?? '?').join(''));
const read = (sdk: ReturnType<typeof fakeSdk>) =>
  (sdk.recognize as jest.Mock).mock.calls.map(([els]) =>
    (els as Tagged[]).map(e => e.tag).join(''),
  );

function setup(strokes: Tagged[], extra: Record<string, any> = {}) {
  const sdk = fakeSdk({
    getCurrentFilePath: async () => ok(NOTE),
    getNotePageTemplate: async () =>
      ok({name: 'user_mini-sample-1-0123456789', md5: 'x'}),
    getElements: async () => ok([...strokes]),
    recognize: byTags,
    ...extra,
  });
  const ctx = testContext(sdk);
  const ahead = createReadAhead(ctx);
  /** Lifts the pen in each square in turn, letting any read finish. */
  const write = async (ids: string[]) => {
    for (const id of ids) {
      ahead.onMotion(lift(id));
      await ahead.idle();
    }
  };
  return {sdk, ctx, ahead, write};
}

describe('reading a crossword ahead of CHECK', () => {
  it('reads a finished word once the pen moves on, never the word being written', async () => {
    const strokes = inkIn([...row(0), ...row(1), '2-0']);
    const {sdk, ctx, write} = setup(strokes);
    // The first lift finds the page; writing along 1A reads nothing.
    await write(row(0));
    expect(sdk.recognize).not.toHaveBeenCalled();
    // On to 5A: 1A is read; 5A (being written) and the half-written Down
    // entries aren't.
    await write(row(1));
    expect(read(sdk)).toEqual(['SPAS']);
    // On to 7A: 5A is read, 1A is kept.
    await write(['2-0']);
    expect(read(sdk)).toEqual(['SPAS', 'TILES']);
    const log = ctx.lines().join('\n');
    expect(log).toMatch(/\[read-ahead\] done \{"calls":1,"ms":\d+\}/);
    // Counts and shapes only: no answers, no note name.
    expect(log).not.toMatch(/SPAS|TILES|Mini - sample/);
  });

  it('CHECK then reads only what changed since', async () => {
    const strokes = inkIn([...row(0), ...row(1), '2-0']);
    const fresh = setup(strokes);
    await checkPuzzle(fresh.ctx);
    const all = read(fresh.sdk).length;
    clearReadingCache();

    const {sdk, ctx, write} = setup(strokes);
    await write([...row(0), ...row(1), '2-0']);
    const before = read(sdk).length;
    expect(before).toBe(2);
    await checkPuzzle(ctx);
    expect(read(sdk).length - before).toBe(all - 2);
    expect(ctx.lines().join('\n')).toMatch(
      /readings reused: ink unchanged since a CHECK \{"count":2\}/,
    );
  });

  it('a tap or menu action stops a read after its current call, then runs', async () => {
    let release: () => void = () => undefined;
    const strokes = inkIn([...row(0), ...row(1), ...row(2)]);
    const {sdk, ctx, ahead, write} = setup(strokes, {
      recognize: (els: Tagged[]) =>
        new Promise(resolve => {
          release = () => resolve(ok(els.map(e => e.tag).join('')));
        }),
    });
    const settle = () => new Promise(r => setImmediate(r));
    await write(row(0));
    for (const id of row(1)) {
      ahead.onMotion(lift(id));
    }
    await settle();
    // 1A is being read; jumping to 7A while it runs asks for one more read.
    expect(sdk.recognize).toHaveBeenCalledTimes(1);
    ahead.onMotion(lift('2-0'));
    let ran = false;
    const run = runProbe(ctx, 'Mini CHECK', [], async () => {
      ran = true;
      return 'ran';
    });
    await settle();
    expect(ran).toBe(false);
    release();
    expect(await run).toEqual({ok: true, summary: 'ran'});
    expect(ran).toBe(true);
    await ahead.idle();
    // The read stopped after 1A: 5A wasn't read, nor read again after.
    expect(sdk.recognize).toHaveBeenCalledTimes(1);
    expect(ctx.lines().join('\n')).toMatch(
      /\[read-ahead\] stopped: something else runs/,
    );
  });

  it('starts nothing while a tap is being handled', async () => {
    const strokes = inkIn([...row(0), ...row(1)]);
    const {sdk, ctx, write} = setup(strokes);
    await write(row(0));
    ctx.state.tryBeginTap(ctx.now());
    await write(['1-0']);
    expect(sdk.recognize).not.toHaveBeenCalled();
  });

  it('ignores the finger and moves of the pen', async () => {
    const strokes = inkIn([...row(0), ...row(1)]);
    const {sdk, ahead, write} = setup(strokes);
    await write(row(0));
    ahead.onMotion(lift('1-0', 1));
    ahead.onMotion({...lift('1-0'), action: 2});
    await ahead.idle();
    expect(sdk.recognize).not.toHaveBeenCalled();
  });

  it('off a crossword note: looks at most every 30 s, reads and logs nothing', async () => {
    let t = 0;
    const sdk = fakeSdk({
      getCurrentFilePath: async () => ok('/storage/emulated/0/Note/Diary.note'),
    });
    const ctx = testContext(sdk, {now: () => t});
    const ahead = createReadAhead(ctx);
    for (let i = 0; i < 5; i++) {
      ahead.onMotion(lift('0-0'));
      await ahead.idle();
      t += 1000;
    }
    expect(sdk.getCurrentFilePath).toHaveBeenCalledTimes(1);
    t += LOOK_EVERY_MS;
    ahead.onMotion(lift('0-0'));
    await ahead.idle();
    expect(sdk.getCurrentFilePath).toHaveBeenCalledTimes(2);
    expect(sdk.getNotePageTemplate).not.toHaveBeenCalled();
    expect(sdk.getElements).not.toHaveBeenCalled();
    expect(ctx.lines()).toEqual([]);
  });
});
