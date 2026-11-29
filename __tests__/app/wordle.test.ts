import {
  gameOf,
  gameOfTemplate,
  openGameReveal,
  runCheck,
} from '../../src/app/games';
import {
  checkWordle,
  currentWordlePage,
  isWordleNotePath,
  readRows,
  revealWordle,
  startTodaysWordle,
  tidyWordleTapMarks,
  tilesOnPage,
  wordleDateFromPath,
  wordleDateFromTemplate,
  wordleNotePath,
  type WordlePage,
} from '../../src/app/wordle';
import {WORDLE_TILES} from '../../src/assets/templates.generated';
import {wordleLayout} from '../../src/layout/wordle';
import {cellKey} from '../../src/model/grid';
import {wordleUrl} from '../../src/nyt/feed';
import {
  clearPuzzleCache,
  keepWordleFeed,
  wordleFeedFile,
} from '../../src/puzzles/repository';
import type {ElementLike, Fetcher} from '../../src/sdk/types';
import {getRoute, setRoute} from '../../src/ui/route';
import {fail, fakeSdk, ok, strokeIn, testContext} from '../helpers/fakes';

type Tagged = ElementLike & {tag?: string};

// Invented answer and feed; not NYT data. The test context's date is 27 Nov.
const DATE = '2026-11-27';
const ANSWER = 'GLYPH';
const FEED = {
  id: 7,
  solution: ANSWER.toLowerCase(),
  print_date: DATE,
  days_since_launch: 9,
  editor: 'Invented Editor',
};
const PRIVATE = '/data/user/0/host/files/plugins/x';
const ROOT = '/storage/emulated/0';
const NOTE = `${ROOT}/Note/SupernotePuzzles/Wordle - ${DATE}.note`;
const MINI_NOTE = `${ROOT}/Note/SupernotePuzzles/Mini - sample-1.note`;
const layout = wordleLayout(DATE, 'x');

/** One stroke per letter, in the given row's squares ('' skips a square). */
function row(r: number, letters: string[] | string): Tagged[] {
  const ls = typeof letters === 'string' ? [...letters] : letters;
  return ls.flatMap((l, c) =>
    l === '' ? [] : [strokeIn(layout.cellRects[r][c], {tag: l})],
  );
}

const byTags = async (els: Tagged[]) => ok(els.map(e => e.tag ?? '?').join(''));

function tileEl(key: string, kind: string, numInPage: number): ElementLike {
  const png = WORDLE_TILES[kind];
  return {
    uuid: `t${numInPage}`,
    type: 200,
    layerNum: 0,
    numInPage,
    picture: {
      picturePath: `${ROOT}/MyStyle/SupernotePuzzles/${png.id}-${png.sha}.png`,
      rect: layout.tileRects[key],
    },
  };
}

function setup(
  elements: ElementLike[] = [],
  extra: Record<string, (...a: any[]) => unknown> = {},
  opts: {keep?: boolean; fetch?: Fetcher} = {},
) {
  const sdk = fakeSdk({
    getPluginDirPath: async () => ok(PRIVATE),
    getCurrentFilePath: async () => ok(NOTE),
    getNotePageTemplate: async () =>
      ok({name: `user_wordle-${DATE}-0123456789`, md5: 'x'}),
    getElements: async () => ok(elements),
    recognize: byTags,
    createPictureElement: async (path: string, rect: unknown) =>
      ok({uuid: 'new-pic', type: 200, picture: {picturePath: path, rect}}),
    ...extra,
  });
  const fetched: string[] = [];
  const ctx = testContext(sdk, {
    fetch:
      opts.fetch ??
      (async url => {
        fetched.push(url);
        return {
          status: 200,
          contentType: 'application/json',
          url,
          text: async () => JSON.stringify(FEED),
        };
      }),
  });
  if (opts.keep !== false) {
    (ctx.files as any).written.set(
      wordleFeedFile(PRIVATE, DATE),
      JSON.stringify(FEED),
    );
  }
  return {ctx, sdk, fetched, files: ctx.files as any};
}

/** Pictures created, as [kind, square] pairs. */
function tilesMade(sdk: ReturnType<typeof setup>['sdk']): string[] {
  return (sdk.createPictureElement as jest.Mock).mock.calls.map(
    ([path, rect]) => {
      const kind = /wtile-([a-z]+-[a-z]+)-/.exec(path)?.[1];
      const key = Object.keys(layout.tileRects).find(
        k => JSON.stringify(layout.tileRects[k]) === JSON.stringify(rect),
      );
      return `${kind} ${key}`;
    },
  );
}

/** Nothing about the answer or the guesses may reach the log. */
function expectQuietLog(lines: string[], words: string[]) {
  const log = lines.join('\n');
  for (const w of [ANSWER, ...words]) {
    expect(log).not.toContain(w);
    expect(log).not.toContain(w.toLowerCase());
  }
}

beforeEach(() => {
  clearPuzzleCache();
  setRoute({screen: 'menu'});
});

describe('Wordle notes and pages', () => {
  it('names a note by date and finds the date again', () => {
    expect(wordleNotePath(DATE, ROOT)).toBe(NOTE);
    expect(wordleDateFromPath(NOTE)).toBe(DATE);
    expect(isWordleNotePath(NOTE)).toBe(true);
    expect(isWordleNotePath(MINI_NOTE)).toBe(false);
    expect(isWordleNotePath(`${ROOT}/Note/Wordle - ${DATE}.note`)).toBe(false);
    expect(wordleDateFromTemplate(`user_wordle-${DATE}-0123456789`)).toBe(DATE);
    expect(wordleDateFromTemplate('user_mini-nyt-2026-11-27-0123456789')).toBe(
      null,
    );
    expect(wordleDateFromTemplate(42)).toBeNull();
  });

  it('picks Wordle by the page template even in a note named like a Mini', async () => {
    const {ctx} = setup(row(0, 'PLANT'), {
      getCurrentFilePath: async () => ok(MINI_NOTE),
    });
    const r = await runCheck(ctx);
    expect(ctx.lines().join('\n')).toMatch(/Wordle CHECK/);
    expect(r.summary).toMatch(/Read: PLANT/);
    expect(gameOfTemplate('user_mini-sample-1-0123456789')).toBe('mini');
    expect(gameOfTemplate('user_lined')).toBeNull();
  });

  it('knows which game a note is', () => {
    expect(gameOf(NOTE)).toBe('wordle');
    expect(gameOf(MINI_NOTE)).toBe('mini');
    expect(gameOf(`${ROOT}/Note/Diary.note`)).toBeNull();
    expect(gameOf(null)).toBeNull();
  });

  it('reads the open page, or says why not', async () => {
    const {ctx} = setup();
    const w = (await currentWordlePage(ctx)) as WordlePage;
    expect(w.date).toBe(DATE);
    expect(w.answer).toBe(ANSWER);

    const other = setup([], {
      getCurrentFilePath: async () => ok(`${ROOT}/Note/Diary.note`),
      getNotePageTemplate: async () => ok({name: 'user_lined', md5: 'x'}),
    });
    expect(await currentWordlePage(other.ctx)).toBe(
      'This page is not a Wordle.',
    );

    clearPuzzleCache();
    const gone = setup([], {}, {keep: false});
    expect(await currentWordlePage(gone.ctx)).toMatch(/isn't kept/);
  });
});

describe("Today's Wordle", () => {
  it('fetches today, keeps the feed privately, draws the page, makes the note and opens it', async () => {
    const {ctx, sdk, files, fetched} = setup([], {}, {keep: false});
    const msg = await startTodaysWordle(ctx);
    expect(msg).toMatch(/write a guess in the first row, then tap CHECK/);
    expect(fetched).toEqual([wordleUrl(DATE)]);
    expect(files.written.has(wordleFeedFile(PRIVATE, DATE))).toBe(true);
    const [[params]] = (sdk.createNote as jest.Mock).mock.calls;
    expect(params.notePath).toBe(NOTE);
    expect(params.template).toMatch(
      new RegExp(
        `/MyStyle/SupernotePuzzles/wordle-${DATE}-[0-9a-f]{10}\\.png$`,
      ),
    );
    const name = `user_${params.template
      .split('/')
      .pop()
      .replace(/\.png$/, '')}`;
    expect(wordleDateFromTemplate(name)).toBe(DATE);
    expect(sdk.openNote).toHaveBeenCalledWith(NOTE, 0);
    expect((await ctx.store.load(`wordle-${DATE}`, NOTE)).checks).toBe(0);
    expectQuietLog(ctx.lines(), ['Invented Editor']);
  });

  it('uses the kept feed without the network, and reopens the note it made', async () => {
    const {ctx, sdk, files, fetched} = setup();
    files.written.set(NOTE, '');
    await startTodaysWordle(ctx);
    expect(fetched).toEqual([]);
    expect(sdk.createNote).not.toHaveBeenCalled();
    expect(sdk.openNote).toHaveBeenCalledWith(NOTE, 0);
  });

  it('says so when the NYT cannot be reached', async () => {
    const {ctx, sdk} = setup(
      [],
      {},
      {
        keep: false,
        fetch: async () => {
          const e = new Error('request failed');
          e.name = 'NetworkError';
          throw e;
        },
      },
    );
    expect(await startTodaysWordle(ctx)).toMatch(/Couldn't reach the NYT/);
    expect(sdk.createNote).not.toHaveBeenCalled();
  });

  it.each([
    [
      "another day's Wordle",
      {...FEED, print_date: '2026-11-26'},
      /different day/,
    ],
    ['an unknown shape', {...FEED, solution: 7}, /shape this version/],
  ])('refuses %s and keeps nothing', async (_, feed, message) => {
    const {ctx, sdk, files} = setup(
      [],
      {},
      {
        keep: false,
        fetch: async url => ({
          status: 200,
          contentType: 'application/json',
          url,
          text: async () => JSON.stringify(feed),
        }),
      },
    );
    expect(await startTodaysWordle(ctx)).toMatch(message);
    expect(files.written.has(wordleFeedFile(PRIVATE, DATE))).toBe(false);
    expect(sdk.createNote).not.toHaveBeenCalled();
  });

  it('keeps the first good copy, but replaces a damaged one', async () => {
    const {ctx, files} = setup([], {}, {keep: false});
    const path = wordleFeedFile(PRIVATE, DATE);
    files.written.set(path, '{not json');
    expect(await keepWordleFeed(ctx, DATE, FEED)).toBe(true);
    expect(JSON.parse(files.written.get(path)).solution).toBe('glyph');
    expect(await keepWordleFeed(ctx, DATE, {...FEED, solution: 'other'})).toBe(
      true,
    );
    expect(JSON.parse(files.written.get(path)).solution).toBe('glyph');
  });
});

describe('Wordle CHECK', () => {
  it('reads a row as a word and shades the squares: dark right place, light elsewhere', async () => {
    // PLANT against GLYPH: P is in the word elsewhere, L is in place.
    const {ctx, sdk} = setup(row(0, 'PLANT'));
    const msg = await checkWordle(ctx);
    expect(msg).toMatch(/Read: PLANT\./);
    expect(tilesMade(sdk)).toEqual(['clear-light 0-0', 'clear-dark 0-1']);
    // Two tiles and the white hairline, inserted together.
    const [[inserted]] = (sdk.insertPageElements as jest.Mock).mock.calls;
    expect(inserted).toHaveLength(3);
    expect(sdk.recognize).toHaveBeenCalledTimes(1);
    expect((await ctx.store.load(`wordle-${DATE}`, NOTE)).checks).toBe(1);
    expectQuietLog(ctx.lines(), ['PLANT']);
  });

  it('solves on the row that matches and remembers when', async () => {
    const {ctx, sdk} = setup([...row(0, 'PLANT'), ...row(1, 'GLYPH')]);
    const msg = await checkWordle(ctx);
    expect(msg).toMatch(/^Solved in 2!/);
    expect(msg).not.toContain(ANSWER);
    expect(tilesMade(sdk).filter(t => t.startsWith('clear-dark'))).toHaveLength(
      6,
    );
    expect((await ctx.store.load(`wordle-${DATE}`, NOTE)).solvedAt).not.toBe(
      null,
    );
    expectQuietLog(ctx.lines(), ['PLANT']);
  });

  it('reads squares alone when the row is not read as five letters', async () => {
    const {ctx, sdk} = setup(row(0, 'PLANT'), {
      recognize: async (els: Tagged[]) =>
        ok(els.length > 1 ? 'PL ANT X' : els.map(e => e.tag).join('')),
    });
    expect(await checkWordle(ctx)).toMatch(/Read: PLANT\./);
    expect(sdk.recognize).toHaveBeenCalledTimes(1 + 5);
  });

  it('maps clear look-alikes and lower case to letters', async () => {
    const {ctx} = setup(row(0, 'GLYPH'), {
      recognize: async (els: Tagged[]) => ok(els.length > 1 ? '6lyph' : '?'),
    });
    expect(await checkWordle(ctx)).toMatch(/^Solved in 1!/);
  });

  it('asks again for an unclear look-alike (a 1 may be I, L or Y)', async () => {
    const {ctx, sdk} = setup(row(0, 'GLYPH'), {
      recognize: async (els: Tagged[]) => ok(els.length > 1 ? 'g1yph' : '1'),
    });
    expect(await checkWordle(ctx)).toMatch(/Row 1: read "G\?YPH"/);
    expect(sdk.createPictureElement).not.toHaveBeenCalled();
  });

  it('asks for a fix when a row is not five letters, and shades nothing for it', async () => {
    const {ctx, sdk} = setup(row(0, ['P', 'L', 'A', 'N', '']));
    const msg = await checkWordle(ctx);
    expect(msg).toMatch(/Row 1: read "PLAN·", not five letters/);
    expect(sdk.createPictureElement).not.toHaveBeenCalled();
    // The hairline alone keeps the batch non-empty.
    expect((sdk.insertPageElements as jest.Mock).mock.calls[0][0]).toHaveLength(
      1,
    );
  });

  it('replaces our tiles from the last CHECK, and leaves other pictures alone', async () => {
    const old = tileEl('0-1', 'clear-dark', 50);
    const theirs: ElementLike = {
      uuid: 'theirs',
      type: 200,
      layerNum: 0,
      numInPage: 51,
      picture: {picturePath: '/x.png', rect: layout.tileRects['0-2']},
    };
    const {ctx, sdk} = setup([...row(0, 'PLANT'), old, theirs]);
    await checkWordle(ctx);
    const [[nums, created]] = (sdk.batchUpdatePageElements as jest.Mock).mock
      .calls;
    expect(nums).toEqual([50]);
    expect(created).toHaveLength(3);
  });

  it('changes nothing when every recognition call fails', async () => {
    const {ctx, sdk} = setup(row(0, 'PLANT'), {
      recognize: async () => fail(116, 'offline'),
    });
    expect(await checkWordle(ctx)).toMatch(/needs Wi-Fi/);
    expect(sdk.insertPageElements).not.toHaveBeenCalled();
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
  });

  it('reads nothing of an empty page and says where to start', async () => {
    const {ctx} = setup();
    const w = (await currentWordlePage(ctx)) as WordlePage;
    const r = await readRows(ctx, w);
    expect(typeof r === 'string' ? r : r.readings.map(x => x.kind)).toEqual(
      Array(6).fill('empty'),
    );
    expect(await checkWordle(ctx)).toMatch(/Nothing written yet/);
  });

  it('from the printed button: runs as Wordle and keeps the dialog out of the log', async () => {
    const {ctx} = setup(row(0, 'PLANT'));
    const r = await runCheck(ctx);
    expect(r.ok).toBe(true);
    expect(r.summary).toMatch(/Read: PLANT/);
    expect(ctx.lines().join('\n')).toMatch(/dialog text not logged/);
    expectQuietLog(ctx.lines(), ['PLANT']);
  });
});

describe('Wordle REVEAL', () => {
  it('opens the answer screen for this note', async () => {
    const {ctx, sdk} = setup();
    await openGameReveal(ctx);
    expect(getRoute()).toEqual({
      screen: 'wordle-reveal',
      date: DATE,
      notePath: NOTE,
      nonce: expect.any(Number),
    });
    expect(sdk.showPluginView).toHaveBeenCalled();
  });

  it('shows the answer once confirmed and remembers it, without logging it', async () => {
    const {ctx} = setup();
    expect(await revealWordle(ctx, DATE, NOTE)).toBe(ANSWER);
    expect((await ctx.store.load(`wordle-${DATE}`, NOTE)).revealed).toContain(
      'answer',
    );
    expect(ctx.lines().join('\n')).toMatch(/answer shown/);
    expectQuietLog(ctx.lines(), []);
  });

  it('tidies the REVEAL tap mark and redraws the tiles that are there', async () => {
    const reveal = layout.page.zones.find(z => z.id === 'REVEAL')!.rect;
    const dot = strokeIn({
      left: reveal.left + 100,
      top: reveal.top + 40,
      right: reveal.left + 120,
      bottom: reveal.top + 60,
    });
    const {ctx, sdk} = setup([
      dot,
      tileEl('0-1', 'clear-dark', 50),
      tileEl('0-0', 'clear-light', 52),
    ]);
    expect(await tidyWordleTapMarks(ctx, NOTE)).toBe('Tidied the tap marks.');
    expect(tilesMade(sdk)).toEqual(['clear-dark 0-1', 'clear-light 0-0']);
    const [[nums]] = (sdk.batchUpdatePageElements as jest.Mock).mock.calls;
    expect([...nums].sort()).toEqual([50, 52, dot.numInPage].sort());
  });

  it('leaves the page alone with no tap mark, or when another note is open', async () => {
    const {ctx, sdk} = setup([tileEl('0-1', 'clear-dark', 50)]);
    expect(await tidyWordleTapMarks(ctx, NOTE)).toBe('No tap marks to tidy.');
    expect(await tidyWordleTapMarks(ctx, `${ROOT}/Note/Other.note`)).toMatch(
      /different note/,
    );
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
    expect(sdk.insertPageElements).not.toHaveBeenCalled();
  });
});

describe('tiles on the page', () => {
  it('finds our tiles by square and shade, once each', async () => {
    const {ctx} = setup();
    const w = (await currentWordlePage(ctx)) as WordlePage;
    const info = (el: ElementLike) => ({
      index: 0,
      type: el.type,
      layer: 0,
      numInPage: el.numInPage,
      nPoints: 0,
      bounds: el.picture!.rect ?? null,
      picturePath: el.picture!.picturePath,
    });
    expect(
      tilesOnPage(w, [
        info(tileEl('2-3', 'solid-dark', 1)),
        info(tileEl('2-3', 'solid-dark', 2)),
        info(tileEl('5-4', 'clear-light', 3)),
      ]),
    ).toEqual([
      {key: cellKey({row: 2, col: 3}), dark: true},
      {key: cellKey({row: 5, col: 4}), dark: false},
    ]);
  });
});
