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
  HARD_MODE_ON,
  HARD_MODE_TOO_LATE,
  NO_WORDLE_REVEAL,
  readRows,
  startEarlierWordle,
  startTodaysWordle,
  wordleHardMode,
  clearKeyCache,
  inkInRows,
  isOurPicture,
  keyImageId,
  letterTileImage,
  wordleDateFromPath,
  wordleDateFromTemplate,
  wordleNotePath,
  type WordlePage,
} from '../../src/app/wordle';
import {wordleLayout} from '../../src/layout/wordle';
import {cellKey} from '../../src/model/grid';
import {wordleUrl} from '../../src/nyt/feed';
import {
  clearPuzzleCache,
  keepWordleFeed,
  wordleFeedFile,
} from '../../src/puzzles/repository';
import {wordListFile} from '../../src/puzzles/wordlist';
import {MIN_WORDS, WORDLE_PAGE_URL} from '../../src/nyt/wordlist';
import {inventedWords} from '../helpers/words';
import {NOTHING_CHECKED, QUESTION_CLOSED} from '../../src/app/confirm';
import {withoutPaths} from '../../src/app/mini';
import {contentId10} from '../../src/render/png';
import {PERMISSION, type ElementLike, type Fetcher} from '../../src/sdk/types';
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
const NOTE = `${ROOT}/Document/Games/Daily Puzzles/${DATE}/Wordle.note`;
const OLD_NOTE = `${ROOT}/Note/SupernotePuzzles/Wordle - ${DATE}.note`;
const MINI_NOTE = `${ROOT}/Note/SupernotePuzzles/Mini - sample-1.note`;
const layout = wordleLayout(DATE, 'x');
const TEMPLATE = `user_wordle2-${DATE}-0123456789`;

/** One stroke per letter, in the given row's squares ('' skips a square). */
function row(r: number, letters: string[] | string): Tagged[] {
  const ls = typeof letters === 'string' ? [...letters] : letters;
  return ls.flatMap((l, c) =>
    l === '' ? [] : [strokeIn(layout.cellRects[r][c], {tag: l})],
  );
}

const byTags = async (els: Tagged[]) => ok(els.map(e => e.tag ?? '?').join(''));

/** A picture of ours on a square (as the note reports it: its own path). */
function tileEl(key: string, numInPage: number): ElementLike {
  return {
    uuid: `t${numInPage}`,
    type: 200,
    layerNum: 0,
    numInPage,
    picture: {
      picturePath: `/note/cache/img${numInPage}.png`,
      rect: layout.tileRects[key],
    },
  };
}

/** Pictures on all five squares of a row, as a CHECK leaves them. */
function printedRow(r: number, firstNum: number): ElementLike[] {
  return [0, 1, 2, 3, 4].map(c => tileEl(`${r}-${c}`, firstNum + c));
}

/**
 * A page that changes when written to, so CHECK can see that its tiles
 * landed (as on the device, where it reads the page again).
 */
function livePage(initial: ElementLike[]) {
  const els = [...initial];
  let next = 100_000;
  // Like the device: a placed picture is read back at its rect, but with
  // the note's own path, not the one we gave.
  const add = (created: readonly ElementLike[]) => {
    for (const c of created) {
      const n = ++next;
      els.push({
        ...c,
        layerNum: 0,
        numInPage: n,
        ...(c.picture
          ? {picture: {...c.picture, picturePath: `/note/cache/img${n}.png`}}
          : {}),
      });
    }
  };
  return {
    getElements: async () => ok([...els]),
    insertPageElements: async (created: ElementLike[]) => {
      add(created);
      return ok(true);
    },
    batchUpdatePageElements: async (nums: number[], created: ElementLike[]) => {
      for (const n of nums) {
        const i = els.findIndex(e => e.numInPage === n);
        if (i >= 0) {
          els.splice(i, 1);
        }
      }
      add(created);
      return ok(true);
    },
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
  };
}

/**
 * An invented word list (not the NYT's): the guesses these tests write.
 * The answer is left out on purpose: the game always takes it.
 */
const WORDS = ['plant', 'plont'];

/** A word list as the plugin keeps it in its private folder. */
function keptList(words: readonly string[], fetched = DATE): string {
  return JSON.stringify({
    version: 1,
    fetched,
    source: '9999',
    words: words.join(','),
  });
}

function setup(
  elements: ElementLike[] = [],
  extra: Record<string, (...a: any[]) => unknown> = {},
  opts: {keep?: boolean; fetch?: Fetcher; words?: string[] | null} = {},
) {
  const sdk = fakeSdk({
    getPluginDirPath: async () => ok(PRIVATE),
    getCurrentFilePath: async () => ok(NOTE),
    getNotePageTemplate: async () => ok({name: TEMPLATE, md5: 'x'}),
    ...livePage(elements),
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
  const words = opts.words === undefined ? WORDS : opts.words;
  if (words !== null) {
    (ctx.files as any).written.set(wordListFile(PRIVATE), keptList(words));
  }
  return {ctx, sdk, fetched, files: ctx.files as any};
}

const SCORES = ['correct', 'present', 'absent'] as const;
const tileIds = new Map<string, string>();

/** A letter tile's picture name: its content id, worked out as CHECK does. */
function tileId(letter: string, score: string, w: number, h: number): string {
  const k = `${letter}-${score}-${w}x${h}`;
  let id = tileIds.get(k);
  if (id === undefined) {
    id = contentId10(
      letterTileImage(letter, score as 'correct', {width: w, height: h}),
    );
    tileIds.set(k, id);
  }
  return id;
}

/**
 * Pictures created: "0-1 L correct" for a letter tile, "key P present" for
 * a key. The letter and shade come from the picture's content id (the file
 * name says nothing else).
 */
function tilesMade(sdk: ReturnType<typeof setup>['sdk']): string[] {
  const same = (a: unknown, b: unknown) =>
    JSON.stringify(a) === JSON.stringify(b);
  return (sdk.createPictureElement as jest.Mock).mock.calls.map(
    ([path, rect]) => {
      const tile = /\/wtile-([0-9a-f]{10})\.png$/.exec(path)?.[1];
      if (tile) {
        const key = Object.keys(layout.tileRects).find(k =>
          same(layout.tileRects[k], rect),
        );
        const w = rect.right - rect.left;
        const h = rect.bottom - rect.top;
        for (const l of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
          const sc = SCORES.find(x => tileId(l, x, w, h) === tile);
          if (sc) {
            return `${key} ${l} ${sc}`;
          }
        }
        return `${key} ?`;
      }
      // Keys: the letter from where it sits, the shade from the picture's
      // content id (the file name says nothing else).
      const letter = Object.keys(layout.keyRects).find(l =>
        same(layout.keyRects[l], rect),
      );
      const id = /\/wkey-([0-9a-f]{10})\.png$/.exec(path)?.[1];
      const size = {
        width: rect.right - rect.left,
        height: rect.bottom - rect.top,
      };
      const state = (['correct', 'present', 'absent'] as const).find(
        st => letter && keyImageId(letter, st, size) === id,
      );
      return letter && state ? `key ${letter} ${state}` : `? ${path}`;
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
  clearKeyCache();
  setRoute({screen: 'menu'});
});

describe('Wordle notes and pages', () => {
  it('names a note by date and finds the date again', () => {
    expect(wordleNotePath(DATE, ROOT)).toBe(NOTE);
    expect(wordleDateFromPath(NOTE)).toBe(DATE);
    expect(isWordleNotePath(NOTE)).toBe(true);
    expect(wordleDateFromPath(OLD_NOTE)).toBe(DATE);
    expect(isWordleNotePath(MINI_NOTE)).toBe(false);
    expect(isWordleNotePath(`${ROOT}/Note/Wordle - ${DATE}.note`)).toBe(false);
    expect(wordleDateFromTemplate(`user_wordle-${DATE}-0123456789`)).toBe(DATE);
    expect(wordleDateFromTemplate(TEMPLATE)).toBe(DATE);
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

    // The kept copy gone (an update empties the plugin's folder): it is
    // fetched again by date; offline, CHECK says so.
    clearPuzzleCache();
    const gone = setup([], {}, {keep: false});
    const back = (await currentWordlePage(gone.ctx)) as WordlePage;
    expect(back.answer).toBe(ANSWER);
    expect(gone.fetched).toEqual([wordleUrl(DATE)]);
    expect(gone.files.written.has(wordleFeedFile(PRIVATE, DATE))).toBe(true);

    clearPuzzleCache();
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
    expect(await currentWordlePage(offline.ctx)).toMatch(
      /saved copy is gone.*check Wi-Fi/,
    );
    expectQuietLog(offline.ctx.lines(), []);
  });

  it("refuses another day's feed when fetching one again", async () => {
    clearPuzzleCache();
    const {ctx} = setup(
      [],
      {},
      {
        keep: false,
        fetch: async url => ({
          status: 200,
          contentType: 'application/json',
          url,
          text: async () => JSON.stringify({...FEED, print_date: '2026-11-26'}),
        }),
      },
    );
    expect(await currentWordlePage(ctx)).toMatch(/another day's Wordle/);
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
        `/MyStyle/SupernotePuzzles/wordle3-${DATE}-[0-9a-f]{10}\\.png$`,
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
  it('prints the guess in its squares on their greys and takes its ink out', async () => {
    // PLANT against GLYPH: P is in the word elsewhere, L is in place.
    const strokes = row(0, 'PLANT');
    const {ctx, sdk} = setup(strokes);
    const msg = await checkWordle(ctx);
    expect(msg).toBe('Read: PLANT.');
    expect(tilesMade(sdk)).toEqual([
      '0-0 P present',
      '0-1 L correct',
      '0-2 A absent',
      '0-3 N absent',
      '0-4 T absent',
      'key P present',
      'key L correct',
      'key A absent',
      'key N absent',
      'key T absent',
    ]);
    expect(ctx.lines().join('\n')).toMatch(/11 of 11 found after \(read 1\)/);
    // The ink goes in the same write as the letters, keys and hairline;
    // then a write of the hairline alone redraws the page.
    const calls = (sdk.batchUpdatePageElements as jest.Mock).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0][0]).toEqual(strokes.map(e => e.numInPage));
    expect(calls[0][1]).toHaveLength(11);
    expect(calls[1][1]).toHaveLength(1);
    expect(sdk.insertPageElements).not.toHaveBeenCalled();
    expect(ctx.lines().join('\n')).toMatch(/5 ink strokes/);
    expect(ctx.lines().join('\n')).toMatch(/"printed":\{"before":0,"now":1\}/);
    expect(sdk.recognize).toHaveBeenCalledTimes(1);
    const state = await ctx.store.load(`wordle-${DATE}`, NOTE);
    expect(state.checks).toBe(1);
    expect(state.confirmed.row1).toBe('PLANT');
    expectQuietLog(ctx.lines(), ['PLANT']);
  });

  it('reads a printed row from the saved game: ink there since is left out', async () => {
    const {ctx, sdk} = setup(row(0, 'PLANT'));
    await checkWordle(ctx);
    // Written over the printed row, and a new guess in row 2.
    const over = strokeIn(layout.cellRects[0][2], {tag: 'O'});
    const next = row(1, 'GLYPH');
    await sdk.insertPageElements([over, ...next], 0);
    (sdk.recognize as jest.Mock).mockClear();
    (sdk.createPictureElement as jest.Mock).mockClear();
    const msg = await checkWordle(ctx);
    expect(msg).toMatch(/^Solved in 2!/);
    // Only the new row was read, and only its ink went.
    expect(sdk.recognize).toHaveBeenCalledTimes(1);
    expect((sdk.confirm as jest.Mock).mock.calls[1][0]).not.toMatch(/Row 1/);
    const elements = (await sdk.getElements(0, NOTE)).value as Tagged[];
    expect(elements.filter(e => e.type === 0).map(e => e.tag)).toEqual(['O']);
    expect(tilesMade(sdk).slice(0, 10)).toEqual([
      '0-0 P present',
      '0-1 L correct',
      '0-2 A absent',
      '0-3 N absent',
      '0-4 T absent',
      '1-0 G correct',
      '1-1 L correct',
      '1-2 Y correct',
      '1-3 P correct',
      '1-4 H correct',
    ]);
    expect(ctx.lines().join('\n')).toMatch(
      /printed rows: not read.*"known":1,"unknown":0/,
    );
    expectQuietLog(ctx.lines(), ['PLANT']);
  });

  it('leaves the ink of rows it does not score', async () => {
    const half = row(1, ['P', 'L', 'A', '', '']);
    const after = row(2, 'PLANT');
    const {ctx, sdk} = setup([...row(0, 'GLYPH'), ...half, ...after]);
    expect(await checkWordle(ctx)).toMatch(/^Solved in 1!/);
    const elements = (await sdk.getElements(0, NOTE)).value as ElementLike[];
    expect(elements.filter(e => e.type === 0).map(e => e.numInPage)).toEqual(
      [...half, ...after].map(e => e.numInPage),
    );
  });

  it('leaves a printed row the saved game lost alone, and says so', async () => {
    const pics = printedRow(0, 60);
    const {ctx, sdk} = setup([...pics, ...row(1, 'PLANT')]);
    const msg = await checkWordle(ctx);
    expect(msg).toMatch(
      /Row 1's printed guess isn't in the saved game, so it was left as it is and not counted\./,
    );
    const [[nums]] = (sdk.batchUpdatePageElements as jest.Mock).mock.calls;
    for (const p of pics) {
      expect(nums).not.toContain(p.numInPage);
    }
    expect(tilesMade(sdk).filter(t => /^\d-\d/.test(t))).toHaveLength(5);
    expect(sdk.recognize).toHaveBeenCalledTimes(1);
  });

  it('solves on the row that matches and remembers when', async () => {
    const {ctx, sdk} = setup([...row(0, 'PLANT'), ...row(1, 'GLYPH')]);
    await checkWordle(ctx);
    (sdk.createPictureElement as jest.Mock).mockClear();
    const msg = await checkWordle(ctx);
    expect(msg).toMatch(/^Solved in 2!/);
    expect(msg).not.toContain(ANSWER);
    expect(
      tilesMade(sdk).filter(t => /^\d-\d .* correct$/.test(t)),
    ).toHaveLength(6);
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
    const old = tileEl('0-1', 50);
    const theirs: ElementLike = {
      uuid: 'theirs',
      type: 200,
      layerNum: 0,
      numInPage: 51,
      picture: {
        picturePath: '/x.png',
        rect: {left: 100, top: 2000, right: 400, bottom: 2200},
      },
    };
    const strokes = row(0, 'PLANT');
    const {ctx, sdk} = setup([...strokes, old, theirs]);
    expect(await checkWordle(ctx)).toBe('Read: PLANT.');
    const [[nums, created]] = (sdk.batchUpdatePageElements as jest.Mock).mock
      .calls;
    expect(nums).toEqual([50, ...strokes.map(e => e.numInPage)]);
    expect(created).toHaveLength(11);
  });

  it('finds its earlier marks by position though the note reports another path', async () => {
    const {ctx, sdk} = setup(row(0, 'PLANT'));
    await checkWordle(ctx);
    const calls = (sdk.batchUpdatePageElements as jest.Mock).mock.calls;
    const first = calls[0][1].length;
    await checkWordle(ctx);
    // The write and the redraw, then the second CHECK's write (no ink left).
    expect(calls).toHaveLength(3);
    const [nums, created] = calls[2];
    // Every mark from the first CHECK is replaced: nothing piles up.
    expect(nums).toHaveLength(first);
    expect(created).toHaveLength(first);
    const log = ctx.lines().join('\n');
    expect(log).toMatch(
      /"ours":10,"folder":"\/note\/cache","keepsOurName":false/,
    );
  });

  it("never logs a key picture's name, even if the note keeps it", async () => {
    // As if the note reported the path we gave (it doesn't today).
    const page = row(0, 'PLANT');
    const els = [...page];
    let n = 200_000;
    const keep = (created: ElementLike[]) => {
      for (const c of created) {
        els.push({...c, layerNum: 0, numInPage: ++n});
      }
      return ok(true);
    };
    const {ctx} = setup(page, {
      getElements: async () => ok([...els]),
      insertPageElements: async (created: ElementLike[]) => keep(created),
      batchUpdatePageElements: async (
        nums: number[],
        created: ElementLike[],
      ) => {
        for (const x of nums) {
          const i = els.findIndex(e => e.numInPage === x);
          if (i >= 0) {
            els.splice(i, 1);
          }
        }
        return keep(created);
      },
    });
    await checkWordle(ctx);
    await checkWordle(ctx);
    const log = ctx.lines().join('\n');
    expect(log).toMatch(/"keepsOurName":true/);
    expect(log).not.toMatch(/wkey-[A-Z]|correct|present|absent/);
  });

  it('keeps file paths out of logged device errors', () => {
    expect(
      withoutPaths('ERR 7 could not read /storage/x/wkey-0123456789.png 4ms'),
    ).toBe('ERR 7 could not read <png> 4ms');
  });

  it('still checks a page made before the keyboard (version 1)', async () => {
    const v1 = wordleLayout(DATE, 'x', undefined, 1);
    const strokes = [...'PLANT'].map((l, c) =>
      strokeIn(v1.cellRects[0][c], {tag: l}),
    );
    const {ctx, sdk} = setup(strokes, {
      getNotePageTemplate: async () =>
        ok({name: `user_wordle-${DATE}-0123456789`, md5: 'x'}),
    });
    expect(await checkWordle(ctx)).toBe('Read: PLANT.');
    // Letter tiles only: a version 1 page has no keyboard.
    expect(
      (sdk.createPictureElement as jest.Mock).mock.calls.map(([p]) =>
        /wtile-/.test(p),
      ),
    ).toEqual(Array(5).fill(true));
  });

  it('reads the page again when the first read after writing comes back short', async () => {
    let writes = 0;
    let shortRead = false;
    const page = row(0, 'PLANT');
    const live = livePage(page);
    const {ctx} = setup(page, {
      batchUpdatePageElements: async (
        nums: number[],
        created: ElementLike[],
      ) => {
        writes += 1;
        shortRead = writes === 1;
        return live.batchUpdatePageElements(nums, created);
      },
      getElements: async () => {
        if (shortRead) {
          // Only the read right after the write.
          shortRead = false;
          return ok([]);
        }
        return live.getElements();
      },
    });
    expect(await checkWordle(ctx)).toBe('Read: PLANT.');
    expect(ctx.lines().join('\n')).toMatch(/0 of 11 found after \(read 1\)/);
    expect(ctx.lines().join('\n')).toMatch(/11 of 11 found after \(read 2\)/);
  });

  it('says so when the tiles did not all land', async () => {
    const {ctx} = setup(row(0, 'PLANT'), {
      batchUpdatePageElements: async () => ok(true), // reports ok, adds nothing
    });
    expect(await checkWordle(ctx)).toMatch(
      /Some letters may not have landed; tap CHECK again/,
    );
  });

  it('writes nothing if a tile cannot be made', async () => {
    const {ctx, sdk} = setup(row(0, 'PLANT'), {
      createPictureElement: async () => fail(500, 'no'),
    });
    expect(await checkWordle(ctx)).toMatch(
      /Couldn't print the guesses on the page; tap CHECK again/,
    );
    expect(sdk.insertPageElements).not.toHaveBeenCalled();
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
  });

  it('counts guesses, not rows, when solved', async () => {
    const {ctx} = setup(row(1, 'GLYPH'));
    expect(await checkWordle(ctx)).toMatch(/^Solved in 1!/);
  });

  it('on a page added to the Wordle note, does nothing', async () => {
    const {ctx, sdk} = setup(row(0, 'PLANT'), {
      getNotePageTemplate: async () => ok({name: 'user_lined', md5: 'x'}),
    });
    expect(await checkWordle(ctx)).toBe('This page is not a Wordle.');
    expect(sdk.recognize).not.toHaveBeenCalled();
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

describe('one guess per CHECK (owner, build 1115)', () => {
  it('reads and prints only the first new row; the rows after wait, inked', async () => {
    const later = row(2, 'PLONT');
    const {ctx, sdk} = setup([
      ...row(0, 'PLANT'),
      ...row(1, 'PLONT'),
      ...later,
    ]);
    const msg = await checkWordle(ctx);
    expect(msg).toMatch(/^Read: PLANT\./);
    expect(msg).toMatch(/One guess per CHECK: rows 2, 3 wait\./);
    expect(sdk.recognize).toHaveBeenCalledTimes(1);
    expect(tilesMade(sdk).filter(t => /^\d-\d/.test(t))).toHaveLength(5);
    expect((sdk.confirm as jest.Mock).mock.calls[0][0]).not.toMatch(/Row 2/);
    // The next CHECK takes row 2, then row 3.
    (sdk.recognize as jest.Mock).mockClear();
    expect(await checkWordle(ctx)).toMatch(/row 3 waits/);
    expect(sdk.recognize).toHaveBeenCalledTimes(1);
    expect(await checkWordle(ctx)).not.toMatch(/wait/);
    const elements = (await sdk.getElements(0, NOTE)).value as ElementLike[];
    expect(elements.filter(e => e.type === 0)).toEqual([]);
    expect(ctx.lines().join('\n')).toMatch(/"waiting":2/);
  });

  it('shows the word when the sixth guess misses it (there is no REVEAL)', async () => {
    const {ctx, sdk} = setup(row(0, 'PLANT'));
    for (let r = 1; r < 6; r++) {
      await checkWordle(ctx);
      await sdk.insertPageElements(row(r, r % 2 ? 'PLONT' : 'PLANT'), 0);
    }
    const msg = await checkWordle(ctx);
    expect(msg).toMatch(`Out of guesses. The word was ${ANSWER}.`);
    // Only in the dialog, never the log.
    expectQuietLog(ctx.lines(), ['PLANT', 'PLONT']);
  });
});

describe('HARD MODE where REVEAL was (owner, build 1115)', () => {
  const V3 = `user_wordle3-${DATE}-0123456789`;
  const hardRect = layout.hardRect!;
  const dotOn = (r: typeof hardRect) =>
    strokeIn({
      left: r.left + 100,
      top: r.top + 40,
      right: r.left + 104,
      bottom: r.top + 44,
    });
  const v3 = (els: ElementLike[] = [], opts: {words?: string[] | null} = {}) =>
    setup(
      els,
      {getNotePageTemplate: async () => ok({name: V3, md5: 'x'})},
      opts,
    );
  /** HARD MODE's picture on the page (ours by its rect). */
  const hardOn = (els: ElementLike[]) =>
    els.filter(
      e =>
        e.type === 200 &&
        JSON.stringify(e.picture!.rect) === JSON.stringify(hardRect),
    ).length;
  const hardEl = (numInPage: number): ElementLike => ({
    uuid: `h${numInPage}`,
    type: 200,
    layerNum: 0,
    numInPage,
    picture: {picturePath: `/note/cache/img${numInPage}.png`, rect: hardRect},
  });

  it('turns on before the first guess, shown by a picture over the button; again turns it off, quietly', async () => {
    const dot = dotOn(hardRect);
    const {ctx, sdk} = v3([dot]);
    await openGameReveal(ctx);
    expect(sdk.showPluginView).not.toHaveBeenCalled();
    expect((sdk.showDialog as jest.Mock).mock.calls[0][0]).toBe(HARD_MODE_ON);
    let els = (await sdk.getElements(0, NOTE)).value as ElementLike[];
    expect(hardOn(els)).toBe(1);
    expect(els).not.toContainEqual(expect.objectContaining({uuid: dot.uuid}));
    expect((sdk.createPictureElement as jest.Mock).mock.calls[0][0]).toMatch(
      /\/whard-[0-9a-f]{10}\.png$/,
    );
    (sdk.showDialog as jest.Mock).mockClear();
    await openGameReveal(ctx);
    els = (await sdk.getElements(0, NOTE)).value as ElementLike[];
    expect(hardOn(els)).toBe(0);
    expect(sdk.showDialog).not.toHaveBeenCalled();
  });

  it("can't be turned on once a guess is printed", async () => {
    const {ctx, sdk} = v3([...printedRow(0, 60), dotOn(hardRect)]);
    expect(await wordleHardMode(ctx)).toBe(HARD_MODE_TOO_LATE);
    const els = (await sdk.getElements(0, NOTE)).value as ElementLike[];
    expect(hardOn(els)).toBe(0);
    expect(els.filter(e => e.type === 0)).toEqual([]);
    expect(sdk.createPictureElement).not.toHaveBeenCalled();
  });

  it('can be turned off at any time', async () => {
    const {ctx, sdk} = v3([...printedRow(0, 60), hardEl(70)]);
    expect(await wordleHardMode(ctx)).toBe('');
    const els = (await sdk.getElements(0, NOTE)).value as ElementLike[];
    expect(hardOn(els)).toBe(0);
    // The printed guess stays.
    expect(els.filter(e => e.type === 200)).toHaveLength(5);
  });

  it("doesn't count a guess that breaks its rules, says which, and keeps the picture through CHECK", async () => {
    // PLANT against GLYPH: L in place, P elsewhere.
    const words = ['plant', 'brick', 'climb', 'blimp'];
    const {ctx, sdk} = v3([hardEl(70), ...row(0, 'PLANT')], {words});
    await checkWordle(ctx);
    await sdk.insertPageElements(row(1, 'BRICK'), 0);
    let msg = await checkWordle(ctx);
    expect(msg).toMatch(
      /Row 2 \(BRICK\): hard mode\. 2nd letter must be L\. It wasn't counted/,
    );
    let els = (await sdk.getElements(0, NOTE)).value as Tagged[];
    expect(els.filter(e => e.type === 0)).toHaveLength(5);
    expect(hardOn(els)).toBe(1);
    // Rewritten: CLIMB keeps L but drops P.
    for (const e of els.filter(x => x.type === 0)) {
      els.splice(els.indexOf(e), 1);
    }
    const page = sdk.getElements as jest.Mock;
    const live = [...els, ...row(1, 'CLIMB')];
    page.mockImplementation(async () => ok([...live]));
    msg = await checkWordle(ctx);
    expect(msg).toMatch(/Guess must contain P\./);
    expect(ctx.lines().join('\n')).toMatch(/hard mode/);
    expectQuietLog(ctx.lines(), ['PLANT', 'BRICK', 'CLIMB']);
  });

  it('a guess that keeps to the rules is scored as usual', async () => {
    const words = ['plant', 'blimp'];
    const {ctx, sdk} = v3([hardEl(70), ...row(0, 'PLANT')], {words});
    await checkWordle(ctx);
    await sdk.insertPageElements(row(1, 'BLIMP'), 0);
    expect(await checkWordle(ctx)).toMatch(/^Read: BLIMP\./);
    const els = (await sdk.getElements(0, NOTE)).value as ElementLike[];
    expect(hardOn(els)).toBe(1);
  });

  it('on a page from before HARD MODE, says Wordle has no REVEAL now and tidies the dot', async () => {
    const reveal = wordleLayout(DATE, 'x', undefined, 2).page.zones.find(
      z => z.id === 'REVEAL',
    )!.rect;
    const dot = dotOn(reveal);
    const {ctx, sdk} = setup([dot, tileEl('0-1', 50)]);
    await openGameReveal(ctx);
    expect(sdk.showPluginView).not.toHaveBeenCalled();
    expect(getRoute()).toEqual({screen: 'menu'});
    expect((sdk.showDialog as jest.Mock).mock.calls[0][0]).toBe(
      NO_WORDLE_REVEAL,
    );
    const els = (await sdk.getElements(0, NOTE)).value as ElementLike[];
    expect(els.filter(e => e.type === 0)).toEqual([]);
    expect(els.filter(e => e.type === 200)).toHaveLength(1);
    expect(sdk.createPictureElement).not.toHaveBeenCalled();
  });
});

describe('our pictures', () => {
  it('are the ones exactly on a tile square or a key, whatever their path', async () => {
    const {ctx} = setup();
    const w = (await currentWordlePage(ctx)) as WordlePage;
    const pic = (rect: {
      left: number;
      top: number;
      right: number;
      bottom: number;
    }) => ({
      index: 0,
      type: 200,
      layer: 0,
      numInPage: 9,
      nPoints: 0,
      bounds: rect,
      picturePath: '/anything.png',
    });
    const k = layout.keyRects.Q;
    expect(
      isOurPicture(w, pic(layout.tileRects[cellKey({row: 2, col: 3})])),
    ).toBe(true);
    expect(isOurPicture(w, pic(k))).toBe(true);
    expect(isOurPicture(w, pic({...k, left: k.left + 1}))).toBe(true);
    expect(isOurPicture(w, pic({...k, left: k.left + 6}))).toBe(false);
    expect(
      isOurPicture(w, pic({left: 100, top: 100, right: 300, bottom: 300})),
    ).toBe(false);
  });
});

describe('letter tiles and ink', () => {
  it('differ by letter and by shade, and are named by content alone', () => {
    const size = {width: 222, height: 222};
    const ids = new Set(
      ['P', 'L'].flatMap(l => SCORES.map(s => tileId(l, s, 222, 222))),
    );
    expect(ids.size).toBe(6);
    expect(contentId10(letterTileImage('P', 'present', size))).toBe(
      tileId('P', 'present', 222, 222),
    );
  });

  it("takes a stroke as a row's when its centre is in the row or the nearer half of a gap", async () => {
    const {ctx} = setup();
    const w = (await currentWordlePage(ctx)) as WordlePage;
    const {zone, where} = inkInRows(w, [1]);
    const sq = layout.cellRects[1][2];
    const at = (y: number, x = (sq.left + sq.right) / 2) => ({
      num: 1,
      points: 9,
      bounds: {left: x - 20, top: y - 20, right: x + 20, bottom: y + 20},
    });
    const gap = layout.cellRects[1][0].top - layout.cellRects[0][0].bottom;
    expect(where(at((sq.top + sq.bottom) / 2))).toBe(true);
    expect(where(at(sq.top - gap / 2 + 2))).toBe(true);
    expect(where(at(sq.top - gap / 2 - 2))).toBe(false);
    expect(where(at(sq.bottom + gap / 2 - 2))).toBe(true);
    expect(where(at(sq.bottom + gap / 2 + 2))).toBe(false);
    expect(where(at((sq.top + sq.bottom) / 2, 100))).toBe(false);
    expect(zone.top).toBeLessThan(sq.top);
    expect(zone.bottom).toBeGreaterThan(sq.bottom);
  });
});

describe('Wordle CHECK asks first', () => {
  it('shows new rows as read and checks nothing on Fix it', async () => {
    const {ctx, sdk} = setup(row(0, 'PLANT'), {
      confirm: async () => ok(false),
    });
    expect(await checkWordle(ctx)).toBe(NOTHING_CHECKED);
    const [[text, yes, no]] = (sdk.confirm as jest.Mock).mock.calls;
    expect(text).toMatch(/Is this what you wrote\?[\s\S]*Row 1: PLANT/);
    expect([yes, no]).toEqual(['Check it', 'Fix it']);
    expect(sdk.createPictureElement).not.toHaveBeenCalled();
    expect(sdk.insertPageElements).not.toHaveBeenCalled();
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
    expect(ctx.lines().join('\n')).toMatch(/asked to confirm.*"answer":"fix"/);
    expectQuietLog(ctx.lines(), ['PLANT']);
  });

  it('asks only about rows that are new or rewritten', async () => {
    let rewritten = false;
    // Nothing is printed (no picture can be made), so the ink stays.
    const {ctx, sdk} = setup([...row(0, 'PLANT')], {
      recognize: async (els: Tagged[]) =>
        ok(els.map(e => (rewritten && e.tag === 'A' ? 'O' : e.tag)).join('')),
      createPictureElement: async () => fail(500, 'no'),
    });
    await checkWordle(ctx);
    await checkWordle(ctx);
    expect(sdk.confirm).toHaveBeenCalledTimes(1);
    rewritten = true;
    await checkWordle(ctx);
    expect(sdk.confirm).toHaveBeenCalledTimes(2);
    expect((sdk.confirm as jest.Mock).mock.calls[1][0]).toMatch(/Row 1: PLONT/);
  });

  it("checks nothing if the question can't be asked, and says why", async () => {
    const {ctx, sdk} = setup(row(0, 'PLANT'), {
      confirm: async () => fail(500, 'no dialog'),
    });
    expect(await checkWordle(ctx)).toBe(QUESTION_CLOSED);
    expect(sdk.insertPageElements).not.toHaveBeenCalled();
  });

  it('says to open Puzzles when an update took the network permission', async () => {
    clearPuzzleCache();
    const {ctx, fetched} = setup(
      [],
      {
        hasPermission: async (p: string) =>
          ok(p === PERMISSION.internet ? 0 : 2),
      },
      {keep: false},
    );
    expect(await currentWordlePage(ctx)).toMatch(
      /needs network access: open Puzzles/,
    );
    expect(fetched).toEqual([]);
  });
});

describe('Wordle: when things are unknown or fail', () => {
  it("scores but draws nothing when the page's template can't be read", async () => {
    const {ctx, sdk} = setup(row(0, 'PLANT'), {
      getNotePageTemplate: async () => fail(118, 'not open'),
    });
    expect(await checkWordle(ctx)).toMatch(
      /^Read: PLANT\.\n\(Couldn't tell which page layout this is/,
    );
    expect(sdk.createPictureElement).not.toHaveBeenCalled();
    expect(sdk.insertPageElements).not.toHaveBeenCalled();
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
  });

  it("checks nothing, and doesn't save over a state, it couldn't load", async () => {
    const {ctx, sdk} = setup(row(0, 'PLANT'));
    const save = jest.spyOn(ctx.store, 'save');
    jest.spyOn(ctx.store, 'load').mockRejectedValue(new Error('io'));
    expect(await checkWordle(ctx)).toBe(
      "Couldn't read the saved game, so nothing was checked. Tap CHECK again.",
    );
    expect(save).not.toHaveBeenCalled();
    expect(sdk.recognize).not.toHaveBeenCalled();
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
  });

  it("prints nothing and keeps the ink when the game can't be saved", async () => {
    const {ctx, sdk} = setup(row(0, 'PLANT'));
    jest.spyOn(ctx.store, 'save').mockRejectedValue(new Error('io'));
    expect(await checkWordle(ctx)).toMatch(
      /^Read: PLANT\.\n\(Couldn't save the game, so the guesses weren't printed; tap CHECK again\.\)$/,
    );
    expect(sdk.createPictureElement).not.toHaveBeenCalled();
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
    expect(sdk.insertPageElements).not.toHaveBeenCalled();
  });

  it('says why HARD MODE did nothing', async () => {
    clearPuzzleCache();
    const {ctx, sdk} = setup(
      [],
      {
        hasPermission: async (p: string) =>
          ok(p === PERMISSION.internet ? 0 : 2),
      },
      {keep: false},
    );
    await openGameReveal(ctx);
    expect(sdk.showPluginView).not.toHaveBeenCalled();
    expect((sdk.showDialog as jest.Mock).mock.calls[0][0]).toMatch(
      /needs network access/,
    );
  });
});

describe('Wordle: the word list', () => {
  // CRANE stands for any word the (invented) list doesn't have.
  it("doesn't take a guess the list doesn't have: no question, nothing scored or printed, its ink kept", async () => {
    const strokes = row(0, 'CRANE');
    const {ctx, sdk} = setup(strokes);
    const msg = await checkWordle(ctx);
    expect(msg).toBe(
      "Row 1 was read as CRANE, which isn't in the NYT's word list, so it wasn't counted (no guess used). If you wrote another word, it was misread: erase it all and write it again, one clear capital in each square.",
    );
    expect(sdk.confirm).not.toHaveBeenCalled();
    expect(tilesMade(sdk).filter(t => /^\d-\d/.test(t))).toEqual([]);
    const elements = (await sdk.getElements(0, NOTE)).value as ElementLike[];
    expect(elements.filter(e => e.type === 0)).toHaveLength(strokes.length);
    const state = await ctx.store.load(`wordle-${DATE}`, NOTE);
    expect(state.confirmed.row1).toBeUndefined();
    expect(state.solvedAt).toBeNull();
    expect(ctx.lines().join('\n')).toMatch(/"rows":\["not in list"/);
    expect(ctx.lines().join('\n')).toMatch(/"wordList":2/);
    expectQuietLog(ctx.lines(), ['CRANE']);
  });

  it('scores the rows it takes and says which it left; the rows after wait for it', async () => {
    const left = row(1, 'CRANE');
    const after = row(2, 'GLYPH');
    const {ctx, sdk} = setup([...row(0, 'PLANT'), ...left, ...after]);
    expect(await checkWordle(ctx)).toMatch(/^Read: PLANT\./);
    const msg = await checkWordle(ctx);
    expect(msg).toBe(
      "Read: PLANT.\nRow 2 was read as CRANE, which isn't in the NYT's word list, so it wasn't counted (no guess used). If you wrote another word, it was misread: erase it all and write it again, one clear capital in each square.\nOne guess per CHECK: row 3 waits. Tap CHECK again for the next.",
    );
    // Asked about row 1 only; row 2 isn't asked about, row 3 wasn't read.
    const [[question]] = (sdk.confirm as jest.Mock).mock.calls;
    expect(question).toMatch(/Row 1: PLANT/);
    expect(question).not.toMatch(/Row [23]/);
    expect(
      tilesMade(sdk)
        .filter(t => /^\d-\d/.test(t))
        .map(t => t[0]),
    ).toEqual(Array(10).fill('0'));
    // The refused row's ink is left, and the waiting row's.
    const elements = (await sdk.getElements(0, NOTE)).value as ElementLike[];
    expect(elements.filter(e => e.type === 0).map(e => e.numInPage)).toEqual(
      [...left, ...after].map(e => e.numInPage),
    );
  });

  it('always takes the answer, as the web game does', async () => {
    // The invented list doesn't have GLYPH.
    const {ctx} = setup(row(0, 'GLYPH'));
    expect(await checkWordle(ctx)).toBe('Solved in 1!');
  });

  it('keeps counting a printed guess though the list no longer has it', async () => {
    const {ctx, sdk, files} = setup(
      row(0, 'CRANE'),
      {},
      {
        words: [...WORDS, 'crane'],
      },
    );
    expect(await checkWordle(ctx)).toBe('Read: CRANE.');
    clearPuzzleCache();
    files.written.set(wordListFile(PRIVATE), keptList(WORDS));
    await sdk.insertPageElements(row(1, 'GLYPH'), 0);
    expect(await checkWordle(ctx)).toBe('Solved in 2!');
  });

  it("without a list, takes every guess and says in the question it wasn't checked", async () => {
    // No list kept, and the page fetched has no scripts.
    const {ctx, sdk, fetched} = setup(row(0, 'CRANE'), {}, {words: null});
    expect(await checkWordle(ctx)).toBe('Read: CRANE.');
    const [[question]] = (sdk.confirm as jest.Mock).mock.calls;
    expect(question).toMatch(
      /Row 1: CRANE\n\n\(The word list couldn't be downloaded, so these weren't checked against it\.\)/,
    );
    expect(fetched).toEqual([WORDLE_PAGE_URL]);
    expect(ctx.lines().join('\n')).toMatch(/"wordList":0/);
  });

  it('downloads the list once when there is none, then uses it', async () => {
    const script = 'https://www.nytimes.com/games-assets/v2/1.a.js';
    const list = [...inventedWords(MIN_WORDS), 'plant'];
    const site: Record<string, string> = {
      [wordleUrl(DATE)]: JSON.stringify(FEED),
      [WORDLE_PAGE_URL]: `<script src="${script}"></script>`,
      [script]: `x=[${list.map(w => `"${w}"`).join(',')}]`,
    };
    const fetched: string[] = [];
    const {ctx, sdk, files} = setup(
      row(0, 'PLANT'),
      {},
      {
        words: null,
        fetch: async url => {
          fetched.push(url);
          return {
            status: 200,
            contentType: 'text/plain',
            url,
            text: async () => site[url] ?? '',
          };
        },
      },
    );
    expect(await checkWordle(ctx)).toBe('Read: PLANT.');
    expect(fetched).toEqual([WORDLE_PAGE_URL, script]);
    expect(files.written.has(wordListFile(PRIVATE))).toBe(true);
    await sdk.insertPageElements(row(1, 'CRANE'), 0);
    expect(await checkWordle(ctx)).toMatch(/Row 2 was read as CRANE/);
    expect(fetched).toHaveLength(2);
    expectQuietLog(ctx.lines(), ['PLANT', 'CRANE']);
  });

  it("is downloaded by Today's Wordle when the kept one is over a week old", async () => {
    const {ctx, files, fetched} = setup([], {}, {keep: false});
    files.written.set(wordListFile(PRIVATE), keptList(WORDS, '2026-11-19'));
    expect(await startTodaysWordle(ctx)).toMatch(/write a guess/);
    expect(fetched).toEqual([wordleUrl(DATE), WORDLE_PAGE_URL]);
    // The refresh found nothing (no scripts): the kept list stays.
    expect(JSON.parse(files.written.get(wordListFile(PRIVATE))).fetched).toBe(
      '2026-11-19',
    );
  });
  // A recogniser that reads the whole row one way and each square another.
  const twoWays =
    (whole: string, alone: Record<string, string> = {}) =>
    async (els: Tagged[]) =>
      ok(
        els.length > 1
          ? whole
          : els.map(e => alone[e.tag ?? ''] ?? e.tag ?? '?').join(''),
      );

  it('settles a misread letter with the list: the squares read alone give the word', async () => {
    // Written PLANT; the row is read as PLQNT, the A alone as A.
    const {ctx, sdk} = setup(row(0, 'PLANT'), {
      recognize: twoWays('PLQNT'),
    });
    expect(await checkWordle(ctx)).toBe('Read: PLANT.');
    expect((sdk.confirm as jest.Mock).mock.calls[0][0]).toMatch(/Row 1: PLANT/);
    expect(sdk.recognize).toHaveBeenCalledTimes(1 + 5);
    expect(ctx.lines().join('\n')).toMatch(
      /row 1: settled by the word list \{"squares":1,"calls":5\}/,
    );
    expectQuietLog(ctx.lines(), ['PLANT', 'PLQNT']);
  });

  it('settles an unclear look-alike with the list (a 1 may be I, L or Y)', async () => {
    const {ctx} = setup(row(0, 'PLANT'), {
      recognize: twoWays('P1ANT', {L: '1'}),
    });
    expect(await checkWordle(ctx)).toBe('Read: PLANT.');
  });

  it('takes a listed word as read, with no more reading', async () => {
    const {ctx, sdk} = setup(row(0, 'PLANT'));
    expect(await checkWordle(ctx)).toBe('Read: PLANT.');
    expect(sdk.recognize).toHaveBeenCalledTimes(1);
    expect(ctx.lines().join('\n')).not.toMatch(/word list \{/);
  });

  it("doesn't choose when the list has two of the readings", async () => {
    // A "1" may be I, L or Y: this list has both PLINT and PLYNT.
    const {ctx, sdk} = setup(
      row(0, 'PLANT'),
      {recognize: twoWays('PL1NT', {A: '1'})},
      {words: ['plint', 'plynt']},
    );
    expect(await checkWordle(ctx)).toMatch(/^Row 1: read "PL\?NT"/);
    expect(sdk.confirm).not.toHaveBeenCalled();
    expect(ctx.lines().join('\n')).toMatch(
      /row 1: not settled by the word list \{"inList":2,"calls":4\}/,
    );
  });

  it("doesn't read more when a square read alone gave nothing", async () => {
    const {ctx, sdk} = setup(row(0, 'PLANT'), {
      recognize: twoWays('PL?NT', {A: '?'}),
    });
    expect(await checkWordle(ctx)).toMatch(/^Row 1: read "PL\?NT"/);
    expect(sdk.recognize).toHaveBeenCalledTimes(1 + 1);
  });

  it('never reads the answer again, though the list lacks it', async () => {
    const {ctx, sdk} = setup(row(0, 'GLYPH'));
    expect(await checkWordle(ctx)).toMatch(/^Solved in 1!/);
    expect(sdk.recognize).toHaveBeenCalledTimes(1);
  });

  it('reads a non-word again, and still refuses it', async () => {
    const {ctx, sdk} = setup(row(0, 'XXXXX'));
    expect(await checkWordle(ctx)).toMatch(/^Row 1 was read as XXXXX/);
    expect(sdk.recognize).toHaveBeenCalledTimes(1 + 5);
    expect(ctx.lines().join('\n')).toMatch(
      /row 1: not settled by the word list \{"inList":0,"calls":5\}/,
    );
  });
});

describe('Another day: Wordle (owner, 2026-12-13)', () => {
  const later = (ctx: {date: () => Date}) => {
    ctx.date = () => new Date(2026, 11, 13, 9, 0, 0);
  };

  it("fetches that date's Wordle and makes its note in that date's folder", async () => {
    const {ctx, sdk, files, fetched} = setup([], {}, {keep: false});
    later(ctx);
    const msg = await startEarlierWordle(ctx, DATE);
    expect(msg).toMatch(/write a guess in the first row, then tap CHECK/);
    // (Then the word list, over a week old by now.)
    expect(fetched[0]).toBe(wordleUrl(DATE));
    expect(files.written.has(wordleFeedFile(PRIVATE, DATE))).toBe(true);
    const [[params]] = (sdk.createNote as jest.Mock).mock.calls;
    expect(params.notePath).toBe(NOTE);
    expect(sdk.openNote).toHaveBeenCalledWith(NOTE, 0);
    expect(ctx.lines().join('\n')).toMatch(
      /earlier Wordle.*"date":"2026-11-27"/,
    );
  });

  it("names the day when it can't be had, and refuses a day to come", async () => {
    const {ctx, sdk} = setup(
      [],
      {},
      {
        keep: false,
        fetch: async url => ({
          status: 404,
          contentType: 'text/html',
          url,
          text: async () => '',
        }),
      },
    );
    later(ctx);
    expect(await startEarlierWordle(ctx, DATE)).toMatch(
      /^Couldn't get the Wordle for Friday, November 27, 2026 \(/,
    );
    expect(await startEarlierWordle(ctx, '2026-12-14')).toBe(
      "There's no Wordle for that day yet.",
    );
    expect(sdk.createNote).not.toHaveBeenCalled();
  });
});
