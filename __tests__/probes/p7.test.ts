import {
  calibrateSetRange,
  compareStrokes,
  movePoints,
  recognDelta,
  rowOffsets,
  runDownAsRows,
  scoreReading,
} from '../../src/probes/p7';
import {miniLayout} from '../../src/layout/mini';
import {SAMPLE_MINI} from '../../src/puzzles/sample';
import type {Point} from '../../src/layout/geometry';
import type {
  ElementLike,
  PointsAccessor,
  RecognPoint,
} from '../../src/sdk/types';
import {fail, fakeSdk, ok, testContext} from '../helpers/fakes';

type Tagged = ElementLike & {tag?: string};

const NOTE = '/storage/emulated/0/Note/SupernotePuzzles/Mini - sample-1.note';
const layout = miniLayout(SAMPLE_MINI);

type Mode =
  | 'inclusive'
  | 'exclusive'
  | 'splice'
  | 'ignores'
  | 'refuses-restore'
  | 'throws-after-write';

/**
 * A point list the fake "native cache" lets us replace, in the ways the real
 * one might behave: end inclusive, end exclusive, or splicing [start, end)
 * out and the values in (which can grow the list).
 */
function mutable<T>(
  items: T[],
  mode: Mode = 'inclusive',
): PointsAccessor<T> & {items: T[]} {
  let writes = 0;
  let throwNextSize = false;
  const acc = {
    items,
    size: async () => {
      if (throwNextSize) {
        throwNextSize = false;
        throw new Error('native gone');
      }
      return acc.items.length === 0 ? -1 : acc.items.length;
    },
    getRange: async (st: number, c: number) =>
      st + c > acc.items.length ? [] : acc.items.slice(st, st + c),
    setRange: async (st: number, e: number, vals: T[]) => {
      writes++;
      if (mode === 'refuses-restore' && writes > 1) {
        return false;
      }
      if (mode === 'throws-after-write' && writes === 1) {
        throwNextSize = true;
      }
      if (mode === 'ignores') {
        return true; // claims success, writes nothing
      }
      if (mode === 'splice') {
        acc.items = [...acc.items.slice(0, st), ...vals, ...acc.items.slice(e)];
        return true;
      }
      const last = mode === 'exclusive' ? e - 1 : e;
      if (last - st + 1 !== vals.length || last >= acc.items.length) {
        return false;
      }
      acc.items = [
        ...acc.items.slice(0, st),
        ...vals,
        ...acc.items.slice(last + 1),
      ];
      return true;
    },
    add: async (i: number, v: T) => {
      acc.items = [...acc.items.slice(0, i), v, ...acc.items.slice(i)];
      return true;
    },
  };
  return acc;
}

let num = 0;
function strokeAt(
  cellId: string,
  tag: string,
  opts: {
    mode?: 'inclusive' | 'exclusive' | 'refuses-restore';
    recogn?: boolean;
  } = {},
): Tagged {
  const r = layout.page.cells.find(c => c.id === cellId)!.rect;
  const pts: Point[] = [
    {x: r.left + 60, y: r.top + 60},
    {x: r.left + 130, y: r.top + 130},
    {x: r.right - 60, y: r.bottom - 60},
  ];
  const recogn: RecognPoint[] = pts.map((p, i) => ({
    X: p.x,
    Y: p.y,
    Flag: 0,
    timestamp: 1000 + i,
  }));
  return {
    uuid: `p7-${++num}`,
    type: 0,
    layerNum: 0,
    numInPage: num,
    tag,
    stroke: {
      penType: 10,
      penColor: 0,
      points: mutable(pts, opts.mode),
      recognPoints:
        opts.recogn === false ? undefined : mutable(recogn, opts.mode),
    },
  };
}

function page(opts: Parameters<typeof strokeAt>[2] = {}): Tagged[] {
  return layout.page.cells.map(c => strokeAt(c.id, c.expected!, opts));
}

/** Reads a row as a word; a column as lines with the 2nd letter misread. */
function rowAware(use: 'points' | 'recogn' = 'points') {
  return async (els: Tagged[]) => {
    const ys = await Promise.all(
      els.map(async e =>
        use === 'points'
          ? (
              await e.stroke!.points!.getRange(0, 1)
            )[0].y
          : (
              await e.stroke!.recognPoints!.getRange(0, 1)
            )[0].Y,
      ),
    );
    const tags = els.map(e => e.tag).join('');
    const isRow = Math.max(...ys) - Math.min(...ys) < 100;
    return ok(
      isRow ? tags : [...tags].map((c, i) => (i === 1 ? 'x' : c)).join('\n'),
    );
  };
}

function setup(
  strokes: Tagged[],
  recognize: (els: Tagged[]) => Promise<unknown> = rowAware(),
  scratchMode: Mode = 'inclusive',
) {
  const sdk = fakeSdk({
    getCurrentFilePath: async () => ok(NOTE),
    getNotePageTemplate: async () =>
      ok({name: 'user_mini-sample-1-0123456789', md5: 'x'}),
    getElements: async () => ok(strokes),
    recognize,
    createStrokeElement: async () =>
      ok({
        uuid: `scratch-${++num}`,
        type: 0,
        stroke: {
          points: mutable<Point>([], scratchMode),
          recognPoints: mutable<RecognPoint>([], scratchMode),
        },
      }),
  });
  return {sdk, ctx: testContext(sdk)};
}

describe('rowOffsets', () => {
  it('lines a column up to the right of its first square', () => {
    const cells = [0, 1, 2].map(i => ({
      left: 500,
      top: 100 + i * 260,
      right: 760,
      bottom: 360 + i * 260,
    }));
    expect(rowOffsets(cells, 1920)).toEqual([
      {dx: 0, dy: 0},
      {dx: 260, dy: -260},
      {dx: 520, dy: -520},
    ]);
  });

  it('pulls the row left when it would run off the page', () => {
    const cells = [0, 1, 2, 3, 4].map(i => ({
      left: 1300,
      top: 100 + i * 260,
      right: 1560,
      bottom: 360 + i * 260,
    }));
    const offs = rowOffsets(cells, 1920);
    const lefts = cells.map((c, i) => c.left + offs[i].dx);
    expect(lefts[0]).toBe(1920 - 5 * 260);
    expect(lefts[4] + 260).toBeLessThanOrEqual(1920);
    expect(new Set(cells.map((c, i) => c.top + offs[i].dy))).toEqual(
      new Set([100]),
    );
  });

  it('is empty for no squares', () => {
    expect(rowOffsets([], 1920)).toEqual([]);
  });
});

describe('recognDelta', () => {
  const pageSize = {width: 1920, height: 2560};
  const px = {left: 400, top: 600, right: 500, bottom: 700};
  it('moves px recognition points by the same offset', () => {
    expect(recognDelta(px, px, {dx: 260, dy: -260}, pageSize)).toEqual({
      dX: 260,
      dY: -260,
      frame: 'px',
    });
  });

  it('converts the offset for EMR recognition points', () => {
    // px → EMR: x_emr = y_px·maxX/(H-1), y_emr = ((W-1) - x_px)·maxY/(W-1)
    const toEmr = (x: number, y: number) => ({
      x: (y * 21632) / 2559,
      y: ((1919 - x) * 16224) / 1919,
    });
    const a = toEmr(px.left, px.top);
    const b = toEmr(px.right, px.bottom);
    const emr = {
      left: Math.min(a.x, b.x),
      top: Math.min(a.y, b.y),
      right: Math.max(a.x, b.x),
      bottom: Math.max(a.y, b.y),
    };
    const d = recognDelta(emr, px, {dx: 260, dy: -260}, pageSize)!;
    expect(d.frame).toBe('emr');
    expect(d.dX).toBeCloseTo((-260 * 21632) / 2559);
    expect(d.dY).toBeCloseTo((-260 * 16224) / 1919);
  });

  it('gives up when the recognition points are somewhere else', () => {
    expect(
      recognDelta(
        {left: 0, top: 0, right: 5, bottom: 5},
        px,
        {dx: 1, dy: 1},
        pageSize,
      ),
    ).toBeNull();
  });
});

describe('calibrateSetRange (scratch lists only)', () => {
  const sample = (i: number) => ({x: i, y: i});
  const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
  it.each(['inclusive', 'exclusive'] as const)(
    'learns an %s end index',
    async mode => {
      expect(
        await calibrateSetRange(
          async () => mutable<Point>([], mode),
          sample,
          same,
        ),
      ).toBe(mode);
    },
  );

  it('treats a list that splices [start, end) as exclusive (same counts, safe)', async () => {
    expect(
      await calibrateSetRange(
        async () => mutable<Point>([], 'splice'),
        sample,
        same,
      ),
    ).toBe('exclusive');
  });

  it('gives up on a list that claims success but writes nothing', async () => {
    expect(
      await calibrateSetRange(
        async () => mutable<Point>([], 'ignores'),
        sample,
        same,
      ),
    ).toBeNull();
  });

  it('gives up without add, setRange or a scratch list', async () => {
    expect(await calibrateSetRange(async () => null, sample, same)).toBeNull();
    expect(
      await calibrateSetRange(
        async () => ({size: async () => -1, getRange: async () => []}),
        sample,
        same,
      ),
    ).toBeNull();
  });
});

describe('movePoints', () => {
  const pts = () => [
    {x: 1, y: 1},
    {x: 2, y: 2},
    {x: 3, y: 3},
  ];
  const shift = (p: Point) => ({x: p.x + 10, y: p.y});
  const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

  it.each(['inclusive', 'exclusive'] as const)(
    'moves and restores with a known %s end index',
    async mode => {
      const acc = mutable(pts(), mode);
      const r = await movePoints(acc, shift, same, mode);
      expect(r.ok).toBe(true);
      expect(acc.items.map(p => p.x)).toEqual([11, 12, 13]);
      if (r.ok) {
        await r.restore();
      }
      expect(acc.items).toEqual(pts());
    },
  );

  it('with the wrong end index it does not take and leaves the copy as it was', async () => {
    const acc = mutable(pts(), 'exclusive');
    const r = await movePoints(acc, shift, same, 'inclusive');
    expect(r).toEqual({ok: false, why: 'setRange did not take', fatal: false});
    expect(acc.items).toEqual(pts());
  });

  it('a splicing cache that grows the copy is fatal (it can not be put back)', async () => {
    const acc = mutable(pts(), 'splice');
    const r = await movePoints(acc, shift, same, 'exclusive');
    // splice [0,3) with 3 values works like exclusive: fine.
    expect(r.ok).toBe(true);
    const acc2 = mutable(pts(), 'splice');
    const r2 = await movePoints(acc2, shift, same, 'inclusive');
    expect(r2).toMatchObject({ok: false, fatal: true});
  });

  it('puts the points back if reading back throws after the write', async () => {
    const acc = mutable(pts(), 'throws-after-write');
    const r = await movePoints(acc, shift, same, 'inclusive');
    expect(r).toMatchObject({ok: false, fatal: false, why: 'native gone'});
    expect(acc.items).toEqual(pts());
  });

  it('reports when there is no setRange or no points', async () => {
    expect(
      await movePoints(
        {size: async () => 3, getRange: async () => pts()},
        shift,
        same,
        'inclusive',
      ),
    ).toEqual({ok: false, why: 'no setRange', fatal: false});
    expect(
      await movePoints(mutable<Point>([]), shift, same, 'inclusive'),
    ).toEqual({ok: false, why: 'no points', fatal: false});
  });

  it('a restore the cache refuses throws, so it gets reported', async () => {
    const acc = mutable(pts(), 'refuses-restore');
    const r = await movePoints(acc, shift, same, 'inclusive');
    expect(r.ok).toBe(true);
    if (r.ok) {
      await expect(r.restore()).rejects.toThrow(/put the points back/);
    }
  });
});

describe('compareStrokes', () => {
  it('counts moved, vanished and appeared strokes', () => {
    const before = new Map([
      [1, 'a'],
      [2, 'b'],
      [3, 'c'],
    ]);
    expect(compareStrokes(before, new Map(before))).toEqual({
      moved: 0,
      vanished: 0,
      appeared: 0,
    });
    expect(
      compareStrokes(
        before,
        new Map([
          [1, 'a'],
          [2, 'B'],
          [4, 'd'],
        ]),
      ),
    ).toEqual({moved: 1, vanished: 1, appeared: 1});
  });
});

describe('scoreReading', () => {
  it('counts squares read as the answer, keeping only the shape', () => {
    expect(scoreReading('S\nx\nN\nT', 'SENT')).toEqual({
      lines: 4,
      letters: 4,
      mapped: true,
      right: 3,
      shape: 'A\na\nA\nA',
    });
    expect(scoreReading('SENT', 'SENT')).toMatchObject({lines: 1, right: 4});
    expect(scoreReading('SE', 'SENT')).toMatchObject({mapped: false, right: 0});
    expect(scoreReading('', 'SENT')).toMatchObject({lines: 0, right: 0});
  });
});

describe('runDownAsRows', () => {
  it('reads every Down answer 3 ways and leaves the page as it was', async () => {
    const strokes = page();
    const snapshot = async () =>
      Promise.all(
        strokes.map(async s => ({
          pts: await s.stroke!.points!.getRange(0, 3),
          rp: await s.stroke!.recognPoints!.getRange(0, 3),
        })),
      );
    const before = await snapshot();
    const {sdk, ctx} = setup(strokes);
    const msg = await runDownAsRows(ctx);
    // 23 squares in 5 Down answers; the column misreads one per answer.
    expect(msg).toMatch(/column: 18\/23/);
    expect(msg).toMatch(/row \(points\): 23\/23/);
    expect(msg).toMatch(/row \(points \+ recognition points\): 23\/23/);
    expect(msg).toMatch(
      /setRange end index: inclusive; recognition points: px/,
    );
    expect(msg).toMatch(/Page unchanged \(23 strokes compared\)/);
    expect(sdk.insertPageElements).not.toHaveBeenCalled();
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
    expect(sdk.saveCurrentNote).not.toHaveBeenCalled();
    // Every point and recognition point is back where it was.
    expect(await snapshot()).toEqual(before);
  });

  it('shows whether the recogniser follows the recognition points', async () => {
    const {ctx} = setup(page(), rowAware('recogn'));
    const msg = await runDownAsRows(ctx);
    expect(msg).toMatch(/row \(points\): 18\/23/);
    expect(msg).toMatch(/row \(points \+ recognition points\): 23\/23/);
  });

  it('logs counts and shapes, never the letters of an answer', async () => {
    const {ctx} = setup(page());
    await runDownAsRows(ctx);
    const log = ctx.lines().join('\n');
    for (const word of ['STAT', 'PILOT', 'ALIKE', 'SEVEN', 'SENT']) {
      expect(log).not.toContain(word);
      expect(log).not.toContain([...word].join('\\n'));
    }
    expect(log).toMatch(/"shape":"A\\na\\nA\\nA"/);
  });

  it('stops and warns loudly if a stroke could not be put back', async () => {
    const {ctx, sdk} = setup(page({mode: 'refuses-restore'}));
    const msg = await runDownAsRows(ctx);
    expect(msg).toMatch(/Stopped early: a stroke copy couldn't be put back/);
    expect(msg).toMatch(/WARNING: the page changed: \d+ strokes moved/);
    expect(ctx.lines().join('\n')).toMatch(/restore failed/);
    // It stopped after the first answer.
    const reads = (sdk.recognize as jest.Mock).mock.calls.length;
    expect(reads).toBeLessThanOrEqual(3);
  });

  it('touches nothing when setRange can not be learnt on scratch strokes', async () => {
    const strokes = page();
    const {ctx, sdk} = setup(strokes, rowAware(), 'ignores');
    const msg = await runDownAsRows(ctx);
    expect(msg).toMatch(/couldn't learn how setRange works/);
    expect(sdk.getElements).not.toHaveBeenCalled();
    expect(sdk.recognize).not.toHaveBeenCalled();
  });

  it('uses an exclusive end index when that is what the scratch shows', async () => {
    const {ctx} = setup(page({mode: 'exclusive'}), rowAware(), 'exclusive');
    const msg = await runDownAsRows(ctx);
    expect(msg).toMatch(/row \(points\): 23\/23/);
    expect(msg).toMatch(/setRange end index: exclusive/);
    expect(msg).toMatch(/Page unchanged/);
  });

  it('stops after a failed recognition, with every copy put back', async () => {
    const strokes = page();
    let calls = 0;
    const {ctx} = setup(strokes, async (els: Tagged[]) =>
      ++calls === 2 ? fail(117, 'timed out') : rowAware()(els),
    );
    const msg = await runDownAsRows(ctx);
    expect(msg).toMatch(/Stopped early: recognition failed/);
    expect(msg).toMatch(/Page unchanged/);
    expect(calls).toBe(2);
  });

  it('works without recognition points', async () => {
    const {ctx} = setup(page({recogn: false}));
    const msg = await runDownAsRows(ctx);
    expect(msg).toMatch(/row \(points\): 23\/23/);
    expect(msg).toMatch(/row \(points \+ recognition points\): not tried/);
    expect(msg).toMatch(/recognition points: none moved/);
    expect(msg).toMatch(/Page unchanged/);
  });

  it('skips answers with an empty square and changes nothing off a puzzle', async () => {
    const strokes = page().filter(s => s.tag !== 'K' && s.tag !== 'V');
    const {ctx} = setup(strokes);
    const msg = await runDownAsRows(ctx);
    expect(ctx.lines().join('\n')).toMatch(/3D: skipped/);
    expect(msg).toMatch(/Page unchanged/);
    const off = testContext(
      fakeSdk({getCurrentFilePath: async () => ok('/x/Diary.note')}),
    );
    expect(await runDownAsRows(off)).toBe('This page is not a puzzle.');
  });
});
