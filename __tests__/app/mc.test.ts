import {NOTHING_CHECKED} from '../../src/app/confirm';
import {
  gameOf,
  gameOfTemplate,
  openGameReveal,
  runCheck,
  runHint,
} from '../../src/app/games';
import {
  asWritten,
  checkMc,
  clearVerdictCache,
  currentMcPage,
  hintMc,
  hintsUsed,
  isMcNotePath,
  mcDateFromPath,
  mcNotePath,
  mcTemplateInfo,
  startTodaysMinuteCryptic,
  verdictImage,
  type McPage,
} from '../../src/app/mc';
import {anchorMark, tickMarks} from '../../src/games/mini';
import {mcLayout} from '../../src/layout/mc';
import {MC_HOST} from '../../src/mc/feed';
import {sansBold} from '../../src/mc/hint';
import {contentId10} from '../../src/render/png';
import {clearMcCache, mcFeedFile} from '../../src/mc/repository';
import type {ElementLike, Fetcher} from '../../src/sdk/types';
import {fail, fakeSdk, ok, strokeIn, testContext} from '../helpers/fakes';
import {MC_DATE, MC_FEED, MC_SECRETS} from '../helpers/mc';

type Tagged = ElementLike & {tag?: string};

const PRIVATE = '/data/user/0/host/files/plugins/x';
const ROOT = '/storage/emulated/0';
const NOTE = `${ROOT}/Note/SupernotePuzzles/Minute Cryptic - ${MC_DATE}.note`;
/** A version 3 page (one HINT button); version 4 has one per hint. */
const TEMPLATE = `user_mc3-${MC_DATE}-0123456789`;
const V4 = {
  getNotePageTemplate: async () =>
    ok({name: `user_mc4-${MC_DATE}-0123456789`, md5: 'x'}),
};
const layout = mcLayout(
  {
    date: MC_DATE,
    clue: 'Invented clue about nothing',
    words: [3, 3],
    setter: 'Made-Up Setter',
    par: 2,
  },
  'x',
);

/** One stroke per letter, box by box ('' leaves a box empty). */
function boxes(letters: string[] | string): Tagged[] {
  const ls = typeof letters === 'string' ? [...letters] : letters;
  return ls.flatMap((l, c) =>
    l === '' ? [] : [strokeIn(layout.boxes[c], {tag: l})],
  );
}

const byTags = async (els: Tagged[]) => ok(els.map(e => e.tag ?? '?').join(''));

/** A page that changes when written to (as on the device). */
function livePage(initial: ElementLike[]) {
  const els = [...initial];
  let next = 100_000;
  const add = (created: readonly ElementLike[]) => {
    for (const c of created) {
      els.push({...c, layerNum: 0, numInPage: ++next});
    }
  };
  return {
    els,
    sdk: {
      getElements: async () => ok([...els]),
      insertPageElements: async (created: ElementLike[]) => {
        add(created);
        return ok(true);
      },
      batchUpdatePageElements: async (
        nums: number[],
        created: ElementLike[],
      ) => {
        for (const n of nums) {
          const i = els.findIndex(e => e.numInPage === n);
          if (i >= 0) {
            els.splice(i, 1);
          }
        }
        add(created);
        return ok(true);
      },
      createPictureElement: async (path: string, rect: unknown) =>
        ok({uuid: 'new-pic', type: 200, picture: {picturePath: path, rect}}),
      createGeometryElement: async (spec: any) =>
        ok({
          uuid: 'new-geo',
          type: 700,
          geometry: {
            type: spec.type,
            points: spec.points,
            penColor: spec.penColor,
            penType: spec.penType,
          },
        }),
    },
  };
}

function setup(
  elements: ElementLike[] = [],
  extra: Record<string, (...a: any[]) => unknown> = {},
  opts: {keep?: boolean; fetch?: Fetcher; feed?: unknown} = {},
) {
  const page = livePage(elements);
  const sdk = fakeSdk({
    getPluginDirPath: async () => ok(PRIVATE),
    getCurrentFilePath: async () => ok(NOTE),
    getNotePageTemplate: async () => ok({name: TEMPLATE, md5: 'x'}),
    ...page.sdk,
    recognize: byTags,
    ...extra,
  });
  const fetched: string[] = [];
  const feed = opts.feed ?? MC_FEED;
  const ctx = testContext(sdk, {
    fetch:
      opts.fetch ??
      (async url => {
        fetched.push(url);
        return {
          status: 200,
          contentType: 'text/plain',
          url,
          text: async () => JSON.stringify(feed),
        };
      }),
  });
  if (opts.keep !== false) {
    (ctx.files as any).written.set(
      mcFeedFile(PRIVATE, MC_DATE),
      JSON.stringify(feed),
    );
  }
  return {ctx, sdk, fetched, files: ctx.files as any, page};
}

/** Nothing from the puzzle, and no time zone, may reach the log. */
function expectQuietLog(lines: string[], more: string[] = []) {
  const log = lines.join('\n');
  for (const s of [...MC_SECRETS, ...more]) {
    expect(log).not.toContain(s);
  }
  expect(log).not.toContain('tz=');
  expect(log).not.toContain(MC_HOST);
  expect(log).not.toMatch(/Etc\/|GMT[+-]/);
}

const geometries = (sdk: ReturnType<typeof setup>['sdk']) =>
  (sdk.createGeometryElement as jest.Mock).mock.calls.map(([s]) => s);

const pictures = (sdk: ReturnType<typeof setup>['sdk']) =>
  (sdk.createPictureElement as jest.Mock).mock.calls.map(([path, rect]) => ({
    path: path as string,
    rect,
  }));

const VERDICT_SIZE = {
  width: layout.verdict.right - layout.verdict.left,
  height: layout.verdict.bottom - layout.verdict.top,
};

/** The picture's file name: its content, nothing else. */
const markFile = (right: boolean) =>
  `mcmark-${contentId10(verdictImage(right, VERDICT_SIZE))}.png`;

/** What is on the page: elements by type (strokes 0, pictures 200, lines 700). */
const onPage = (els: ElementLike[], type: number) =>
  els.filter(e => e.type === type);

/** A page redraw: the hairline put in, then written again; ink untouched. */
function expectRedrawOnly(
  sdk: ReturnType<typeof setup>['sdk'],
  page: ReturnType<typeof setup>['page'],
  strokes: number,
) {
  expect(sdk.createPictureElement).not.toHaveBeenCalled();
  expect(geometries(sdk).every(g => g.penColor === 0xfe)).toBe(true);
  const calls = (sdk.batchUpdatePageElements as jest.Mock).mock.calls;
  expect(calls.length).toBeGreaterThanOrEqual(1);
  // The last write removes our hairline only: no stroke, so the page redraws.
  const [removed, added] = calls[calls.length - 1];
  expect(removed).toHaveLength(1);
  expect(added).toHaveLength(1);
  expect(onPage(page.els, 0)).toHaveLength(strokes);
  expect(onPage(page.els, 700)).toHaveLength(1);
}

beforeEach(() => {
  clearMcCache();
  clearVerdictCache();
});

describe('Minute Cryptic notes and pages', () => {
  it('names a note by date and finds the date again', () => {
    expect(mcNotePath(MC_DATE, ROOT)).toBe(NOTE);
    expect(mcDateFromPath(NOTE)).toBe(MC_DATE);
    expect(isMcNotePath(NOTE)).toBe(true);
    expect(isMcNotePath(`${ROOT}/Note/Minute Cryptic - ${MC_DATE}.note`)).toBe(
      false,
    );
    expect(isMcNotePath(null)).toBe(false);
    expect(mcTemplateInfo(TEMPLATE)).toEqual({date: MC_DATE, version: 3});
    expect(mcTemplateInfo(`user_mc1-${MC_DATE}-0123456789`)?.version).toBe(1);
    expect(mcTemplateInfo('user_wordle2-2026-11-27-0123456789')).toBeNull();
    expect(mcTemplateInfo(7)).toBeNull();
  });

  it('is a game of its own', () => {
    expect(gameOf(NOTE)).toBe('mc');
    expect(gameOfTemplate(TEMPLATE)).toBe('mc');
    expect(gameOfTemplate('user_mini-sample-1-0123456789')).toBe('mini');
    expect(gameOfTemplate('user_wordle2-2026-11-27-0123456789')).toBe('wordle');
  });

  it('finds the open page, or says why not', async () => {
    const {ctx} = setup();
    const w = (await currentMcPage(ctx)) as McPage;
    expect(w.puzzle.answer).toBe('PENNIB');
    expect(w.layout.boxes).toEqual(layout.boxes);

    const scratch = setup([], {
      getNotePageTemplate: async () => ok({name: 'user_lined', md5: 'x'}),
    });
    expect(await currentMcPage(scratch.ctx)).toBe(
      'This page is not a Minute Cryptic.',
    );

    // The template unreadable: by the note's name.
    const byName = setup([], {getNotePageTemplate: async () => fail(104)});
    expect(((await currentMcPage(byName.ctx)) as McPage).puzzle.date).toBe(
      MC_DATE,
    );
  });

  it("fetches today's again if its kept copy is gone, not another day's", async () => {
    const gone = setup([], {}, {keep: false});
    expect(((await currentMcPage(gone.ctx)) as McPage).puzzle.date).toBe(
      MC_DATE,
    );
    expect(gone.fetched).toHaveLength(1);

    clearMcCache();
    const old = setup(
      [],
      {
        getCurrentFilePath: async () =>
          ok(`${ROOT}/Note/SupernotePuzzles/Minute Cryptic - 2026-11-20.note`),
        getNotePageTemplate: async () =>
          ok({name: 'user_mc1-2026-11-20-0123456789', md5: 'x'}),
      },
      {keep: false},
    );
    expect(await currentMcPage(old.ctx)).toMatch(
      /kept copy is gone.*only today's/,
    );
    expect(old.fetched).toHaveLength(0);
  });
});

describe("Today's Minute Cryptic", () => {
  it('fetches today by the clock, keeps it privately, draws the page, makes the note and opens it', async () => {
    const {ctx, sdk, files, fetched} = setup([], {}, {keep: false});
    const msg = await startTodaysMinuteCryptic(ctx);
    expect(msg).toMatch(/write the answer in the boxes, then tap CHECK/);
    expect(fetched).toHaveLength(1);
    const url = new URL(fetched[0]);
    expect(url.host).toBe(MC_HOST);
    expect(url.pathname).toBe('/api/daily_puzzle/today');
    expect(url.searchParams.get('tz')).toBeTruthy();
    expect(files.written.has(mcFeedFile(PRIVATE, MC_DATE))).toBe(true);
    const [[params]] = (sdk.createNote as jest.Mock).mock.calls;
    expect(params.notePath).toBe(NOTE);
    expect(params.template).toMatch(
      new RegExp(
        `/MyStyle/SupernotePuzzles/mc4-${MC_DATE}-[0-9a-f]{10}\\.png$`,
      ),
    );
    const name = `user_${params.template
      .split('/')
      .pop()
      .replace(/\.png$/, '')}`;
    expect(mcTemplateInfo(name)?.date).toBe(MC_DATE);
    expect(sdk.openNote).toHaveBeenCalledWith(NOTE, 0);
    expect((await ctx.store.load(`mc-${MC_DATE}`, NOTE)).checks).toBe(0);
    expectQuietLog(ctx.lines(), [url.searchParams.get('tz') as string]);
  });

  it('reopens an existing note without fetching or drawing', async () => {
    const {ctx, sdk, files, fetched} = setup();
    files.written.set(NOTE, '');
    await startTodaysMinuteCryptic(ctx);
    expect(fetched).toHaveLength(0);
    expect(sdk.createNote).not.toHaveBeenCalled();
    expect(sdk.openNote).toHaveBeenCalledWith(NOTE, 0);
  });

  it('says why when there is no puzzle to play', async () => {
    const offline = setup(
      [],
      {},
      {
        keep: false,
        fetch: async () => {
          throw new TypeError('Network request failed');
        },
      },
    );
    expect(await startTodaysMinuteCryptic(offline.ctx)).toMatch(
      /Couldn't reach Minute Cryptic/,
    );

    const otherDay = setup(
      [],
      {},
      {keep: false, feed: {...MC_FEED, date: '2026-11-26'}},
    );
    expect(await startTodaysMinuteCryptic(otherDay.ctx)).toMatch(
      /different day's puzzle/,
    );

    const odd = setup([], {}, {keep: false, feed: {...MC_FEED, clue: []}});
    expect(await startTodaysMinuteCryptic(odd.ctx)).toMatch(
      /shape this version doesn't know/,
    );

    const noNet = setup([], {hasPermission: async () => ok(0)}, {keep: false});
    expect(await startTodaysMinuteCryptic(noNet.ctx)).toMatch(
      /needs network access/,
    );
    expect(noNet.fetched).toHaveLength(0);
    for (const s of [offline, otherDay, odd, noNet]) {
      expect(s.sdk.createNote).not.toHaveBeenCalled();
      expectQuietLog(s.ctx.lines());
    }
  });
});

describe('HINT', () => {
  it('shows hint 1 straight away, with its clue part in bold', async () => {
    const {ctx, sdk} = setup();
    const msg = await hintMc(ctx);
    expect(msg).toContain('Hint 1 of 3 · Definition');
    expect(msg).toContain(`${sansBold('Invented')} clue about nothing (3,3)`);
    expect(msg).toContain('First made-up hint.');
    expect(msg).toContain('Hints used: 1 of 3 · par 2');
    expect(sdk.confirm).not.toHaveBeenCalled();
    const state = await ctx.store.load(`mc-${MC_DATE}`, NOTE);
    expect(hintsUsed(state)).toBe(1);
    expectQuietLog(ctx.lines());
    expect(ctx.lines().join('\n')).toMatch(/hint shown.*"hint":1/);
  });

  it('then shows the last hint again and asks before the next', async () => {
    const answers = [true, false];
    const {ctx, sdk} = setup([], {
      confirm: async () => ok(answers.shift()),
    });
    await hintMc(ctx);
    const second = await hintMc(ctx);
    const [[asked, yes, no]] = (sdk.confirm as jest.Mock).mock.calls;
    expect(asked).toContain('First made-up hint.');
    expect(asked).toContain('Show hint 2? It counts toward par.');
    expect([yes, no]).toEqual(['Next hint', 'Close']);
    expect(second).toContain('Second made-up hint.');
    expect(second).toContain('Hints used: 2 of 3');

    // "Close": nothing more is shown, and no hint is used.
    expect(await hintMc(ctx)).toBe('');
    const state = await ctx.store.load(`mc-${MC_DATE}`, NOTE);
    expect(hintsUsed(state)).toBe(2);
    expectQuietLog(ctx.lines());
  });

  it('after the last hint, shows it again and says so', async () => {
    const {ctx, sdk} = setup();
    for (let i = 0; i < 3; i++) {
      await hintMc(ctx);
    }
    (sdk.confirm as jest.Mock).mockClear();
    const msg = await hintMc(ctx);
    expect(msg).toContain('Third made-up hint.');
    expect(msg).toContain('That was the last hint. Hints used: 3 of 3');
    expect(sdk.confirm).not.toHaveBeenCalled();
  });

  it('redraws the page before its dialog, leaving the ink alone', async () => {
    const {ctx, sdk, page} = setup(boxes(['P', 'E', '']));
    await hintMc(ctx);
    expectRedrawOnly(sdk, page, 2);
    expect(ctx.lines().join('\n')).toMatch(/page redrawn.*"second":"done"/);
    expectQuietLog(ctx.lines());
  });

  it('says so when the puzzle has no hints', async () => {
    const {ctx} = setup([], {}, {feed: {...MC_FEED, hints: []}});
    expect(await hintMc(ctx)).toBe("Today's puzzle came with no hints.");
  });

  it('runs from the printed button without logging the dialog', async () => {
    const {ctx} = setup();
    const r = await runHint(ctx);
    expect(r.ok).toBe(true);
    expect(r.summary).toContain('Hint 1 of 3');
    expect(ctx.lines().join('\n')).toMatch(
      /Minute Cryptic HINT.*done \(dialog text not logged\)/,
    );
    expectQuietLog(ctx.lines());
  });
});

describe('hint buttons (page version 4)', () => {
  it('shows the hint whose button was tapped, by its type, counted once', async () => {
    const {ctx, sdk} = setup([], V4);
    const third = await hintMc(ctx, 'HINT-3');
    expect(third).toMatch(/^Answer hint\n/);
    expect(third).toContain('Third made-up hint.');
    expect(third).toContain('Hints used: 1 of 3 · par 2');
    expect(sdk.confirm).not.toHaveBeenCalled();
    // Again: the same hint, not counted twice.
    const again = await hintMc(ctx, 'HINT-3');
    expect(again).toContain('Third made-up hint.');
    expect(again).toContain('Hints used: 1 of 3');
    // Another, in any order: counted.
    const first = await hintMc(ctx, 'HINT-1');
    expect(first).toMatch(/^Definition hint\n/);
    expect(first).toContain(`${sansBold('Invented')} clue about nothing`);
    expect(first).toContain('Hints used: 2 of 3');
    expect(sdk.confirm).not.toHaveBeenCalled();
    const state = await ctx.store.load(`mc-${MC_DATE}`, NOTE);
    expect([...state.revealed].sort()).toEqual(['hint1', 'hint3']);
    const log = ctx.lines().join('\n');
    expect(log).toMatch(/hint shown again.*"hint":3/);
    expect(log).not.toMatch(/wordplay|Definition|DEFINITION/);
    expectQuietLog(ctx.lines());
  });

  it('shows nothing and writes nothing where no button is printed', async () => {
    // HINT's old spot, between two buttons, on a page with three.
    const {ctx, sdk} = setup([], V4);
    expect(await hintMc(ctx, 'HINT')).toBe('');
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
    expect(sdk.insertPageElements).not.toHaveBeenCalled();
    // An older page has no button left of HINT.
    const old = setup();
    expect(await hintMc(old.ctx, 'HINT-1')).toBe('');
    expect(old.sdk.insertPageElements).not.toHaveBeenCalled();
    expect((await old.ctx.store.load(`mc-${MC_DATE}`, NOTE)).revealed).toEqual(
      [],
    );
  });

  it('on an older page, the middle button is HINT: the next hint', async () => {
    const {ctx} = setup();
    expect(await hintMc(ctx, 'HINT-2')).toContain('Hint 1 of 3 · Definition');
  });

  it('after a wrong answer, CHECK names the hints not yet seen', async () => {
    const {ctx} = setup(boxes('PENNIT'), V4);
    expect(await checkMc(ctx)).toBe(
      'Not right yet. Hints used: 0 of 3 · par 2. Tap DEFINITION, WORDPLAY or ANSWER for a hint.',
    );
    await hintMc(ctx, 'HINT-2');
    expect(await checkMc(ctx)).toMatch(
      /Tap DEFINITION or ANSWER for a hint\.$/,
    );
    await hintMc(ctx, 'HINT-1');
    await hintMc(ctx, 'HINT-3');
    expect(await checkMc(ctx)).toMatch(
      /Hints used: 3 of 3 · par 2\. The hint buttons show the hints again\.$/,
    );
  });

  it('runs from the printed button without logging the dialog', async () => {
    const {ctx} = setup([], V4);
    const r = await runHint(ctx, 'HINT-2');
    expect(r.summary).toMatch(/^Wordplay hint/);
    expect(ctx.lines().join('\n')).toMatch(
      /Minute Cryptic HINT.*done \(dialog text not logged\)/,
    );
    expectQuietLog(ctx.lines());
  });
});

describe('CHECK', () => {
  it('asks for an answer on an empty page', async () => {
    const {ctx, sdk, page} = setup();
    expect(await checkMc(ctx)).toMatch(/Write your answer in the boxes/);
    expect(sdk.confirm).not.toHaveBeenCalled();
    expectRedrawOnly(sdk, page, 0);
  });

  it('shows what was read when a box is empty, and redraws the page', async () => {
    const {ctx, sdk, page} = setup(boxes(['P', 'E', '', 'N', 'I', 'B']));
    const msg = await checkMc(ctx);
    expect(msg).toMatch(/^Read so far: PE· NIB/);
    expect(sdk.confirm).not.toHaveBeenCalled();
    // Build 1086: the letters vanished from the screen until the next write.
    expectRedrawOnly(sdk, page, 5);
    expect((await ctx.store.load(`mc-${MC_DATE}`, NOTE)).checks).toBe(0);
  });

  it('takes the tap dot off when it redraws the page', async () => {
    const check = layout.page.zones.find(z => z.id === 'CHECK')!.rect;
    const dot = strokeIn({
      left: check.left + 100,
      top: check.top + 50,
      right: check.left + 112,
      bottom: check.top + 62,
    });
    const {ctx, sdk, page} = setup([...boxes(['P', 'E', '']), dot]);
    await checkMc(ctx);
    const calls = (sdk.batchUpdatePageElements as jest.Mock).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0][0]).toEqual([dot.numInPage]);
    expect(calls[1][0]).not.toContain(dot.numInPage);
    expect(page.els).not.toContain(dot);
    expect(onPage(page.els, 0)).toHaveLength(2);
  });

  it('a right answer, once confirmed, gets a tick and is remembered', async () => {
    const {ctx, sdk, page} = setup(boxes('PENNIB'));
    const msg = await checkMc(ctx);
    const [[asked]] = (sdk.confirm as jest.Mock).mock.calls;
    expect(asked).toContain('PEN NIB (3,3)');
    expect(msg).toBe('Solved! Hints used: 0 of 3 · par 2.');
    // A tick picture on the verdict spot, and the hairline.
    const [pic] = pictures(sdk);
    expect(pic.rect).toEqual(layout.verdict);
    expect(pic.path).toBe(`${ROOT}/MyStyle/SupernotePuzzles/${markFile(true)}`);
    expect(geometries(sdk).every(g => g.penColor === 0xfe)).toBe(true);
    expect(onPage(page.els, 200)).toHaveLength(1);
    expect(onPage(page.els, 700)).toHaveLength(1);
    const state = await ctx.store.load(`mc-${MC_DATE}`, NOTE);
    expect(state.checks).toBe(1);
    expect(state.solvedAt).not.toBeNull();
    expect(state.confirmed.answer).toBe('PEN NIB');

    // Again: not asked a second time, and the old mark is replaced.
    (sdk.confirm as jest.Mock).mockClear();
    expect(await checkMc(ctx)).toMatch(/^Solved!/);
    expect(sdk.confirm).not.toHaveBeenCalled();
    expect(sdk.batchUpdatePageElements).toHaveBeenCalled();
    expect(onPage(page.els, 200)).toHaveLength(1);
    expect(onPage(page.els, 700)).toHaveLength(1);
    expect(ctx.lines().join('\n')).toMatch(/2 of 2 found after/);
    expectQuietLog(ctx.lines());
  });

  it('replaces a mark drawn as lines (pages checked before 1087)', async () => {
    const r = layout.verdict;
    const old = [...tickMarks(r), ...anchorMark(layout.anchorZone)].map(
      (g, i) => ({
        uuid: `old-${i}`,
        type: 700,
        numInPage: 50 + i,
        layerNum: 0,
        geometry: g,
      }),
    );
    const {ctx, page} = setup([...boxes('PENNIT'), ...old]);
    await checkMc(ctx);
    expect(onPage(page.els, 700)).toHaveLength(1);
    expect(page.els.some(e => e.uuid.startsWith('old-'))).toBe(false);
    expect(onPage(page.els, 200)).toHaveLength(1);
  });

  it('draws the mark as lines if the picture fails', async () => {
    const {ctx, sdk, page} = setup(boxes('PENNIB'), {
      createPictureElement: async () => fail(500, 'no'),
    });
    expect(await checkMc(ctx)).toBe('Solved! Hints used: 0 of 3 · par 2.');
    // A tick's two lines and the hairline.
    expect(geometries(sdk).filter(g => g.penColor === 0)).toHaveLength(2);
    expect(onPage(page.els, 700)).toHaveLength(3);
    expect(onPage(page.els, 200)).toHaveLength(0);
    expect(ctx.lines().join('\n')).toMatch(/mark drawn as lines/);
    expectQuietLog(ctx.lines());
  });

  it('leaves letters written at the anagram wheel out of the answer', async () => {
    const wheel = layout.wheel.dots.map((d, i) =>
      strokeIn(
        {left: d.x - 30, top: d.y - 40, right: d.x + 30, bottom: d.y + 40},
        {tag: 'XYZXYZ'[i]},
      ),
    );
    const {ctx, sdk} = setup([...wheel, ...boxes('PENNIB')]);
    expect(await checkMc(ctx)).toMatch(/^Solved!/);
    const [[asked]] = (sdk.confirm as jest.Mock).mock.calls;
    expect(asked).toContain('PEN NIB (3,3)');
  });

  it('reads a page made before the boxes moved where it printed them', async () => {
    const old = mcLayout(
      {
        date: MC_DATE,
        clue: 'Invented clue about nothing',
        words: [3, 3],
        setter: '',
        par: 2,
      },
      'x',
      undefined,
      2,
    );
    expect(old.boxes[0].top).not.toBe(layout.boxes[0].top);
    const strokes = [...'PENNIB'].map((t, c) =>
      strokeIn(old.boxes[c], {tag: t}),
    );
    const {ctx} = setup(strokes, {
      getNotePageTemplate: async () =>
        ok({name: `user_mc2-${MC_DATE}-0123456789`, md5: 'x'}),
    });
    expect(await checkMc(ctx)).toMatch(/^Solved!/);
  });

  it('takes a pen tap dot off in a write of its own, then replaces the mark', async () => {
    const {ctx, sdk, page} = setup(boxes('PENNIB'));
    await checkMc(ctx);
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
    const check = layout.page.zones.find(z => z.id === 'CHECK')!.rect;
    const dot = strokeIn({
      left: check.left + 100,
      top: check.top + 50,
      right: check.left + 112,
      bottom: check.top + 62,
    });
    page.els.push(dot);
    await checkMc(ctx);
    const calls = (sdk.batchUpdatePageElements as jest.Mock).mock.calls;
    expect(calls).toHaveLength(2);
    // First: the dot and our hairline out, the hairline back in.
    const [removedFirst, addedFirst] = calls[0];
    expect(removedFirst).toContain(dot.numInPage);
    expect(removedFirst).toHaveLength(2);
    expect(addedFirst).toHaveLength(1);
    // Then the verdict: our marks only (picture and hairline), no stroke.
    const [removedThen, addedThen] = calls[1];
    expect(removedThen).not.toContain(dot.numInPage);
    expect(removedThen).toHaveLength(2);
    expect(addedThen).toHaveLength(2);
    expect(page.els).not.toContain(dot);
  });

  it('a wrong answer gets a cross and points at HINT', async () => {
    const {ctx, sdk} = setup(boxes('PENNIT'));
    const msg = await checkMc(ctx);
    expect(msg).toBe(
      'Not right yet. Hints used: 0 of 3 · par 2. HINT gives the next hint.',
    );
    expect(pictures(sdk).map(p => p.path.split('/').pop())).toEqual([
      markFile(false),
    ]);
    expect(markFile(false)).not.toBe(markFile(true));
    const state = await ctx.store.load(`mc-${MC_DATE}`, NOTE);
    expect(state.solvedAt).toBeNull();
    expectQuietLog(ctx.lines(), ['PENNIT', 'PEN NIT']);
  });

  it('checks nothing when the owner says it was misread', async () => {
    const {ctx, sdk, page} = setup(boxes('PENNIB'), {
      confirm: async () => ok(false),
    });
    expect(await checkMc(ctx)).toBe(NOTHING_CHECKED);
    expect(sdk.createPictureElement).not.toHaveBeenCalled();
    expectRedrawOnly(sdk, page, 6);
    expect((await ctx.store.load(`mc-${MC_DATE}`, NOTE)).checks).toBe(0);
  });

  it('runs from the printed button without logging the dialog', async () => {
    const {ctx} = setup(boxes('PENNIB'));
    const r = await runCheck(ctx);
    expect(r.summary).toMatch(/^Solved!/);
    expect(ctx.lines().join('\n')).toMatch(
      /Minute Cryptic CHECK.*done \(dialog text not logged\)/,
    );
    expectQuietLog(ctx.lines());
  });
});

describe('REVEAL', () => {
  it('says it comes next, after redrawing the page', async () => {
    const {ctx, sdk, page} = setup(boxes(['P']));
    await openGameReveal(ctx);
    expect((sdk.showDialog as jest.Mock).mock.calls[0][0]).toMatch(
      /REVEAL isn't ready yet for Minute Cryptic/,
    );
    expectRedrawOnly(sdk, page, 1);
  });
});

describe('the mark as a picture', () => {
  it('draws a tick and a cross with a round pen, white around them', () => {
    const tick = verdictImage(true, VERDICT_SIZE);
    const cross = verdictImage(false, VERDICT_SIZE);
    expect(contentId10(tick)).not.toBe(contentId10(cross));
    expect(contentId10(verdictImage(true, VERDICT_SIZE))).toBe(
      contentId10(tick),
    );
  });
});

describe('the answer as written', () => {
  it('spaces words and marks unread and empty boxes', () => {
    expect(
      asWritten(
        ['P', 'E', null, 'N', null, 'B'],
        [true, true, false, true, true, true],
        [3, 3],
      ),
    ).toBe('PE· N?B');
  });
});
