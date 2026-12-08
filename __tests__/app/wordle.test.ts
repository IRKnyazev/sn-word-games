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
  clearKeyCache,
  isOurPicture,
  keyImageId,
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
import {NOTHING_CHECKED, QUESTION_CLOSED} from '../../src/app/confirm';
import {withoutPaths} from '../../src/app/mini';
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
const NOTE = `${ROOT}/Document/Games/${DATE}/Wordle.note`;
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

function setup(
  elements: ElementLike[] = [],
  extra: Record<string, (...a: any[]) => unknown> = {},
  opts: {keep?: boolean; fetch?: Fetcher} = {},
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
  return {ctx, sdk, fetched, files: ctx.files as any};
}

/** Pictures created: "solid-dark 0-1" for a tile, "key P present" for a key. */
function tilesMade(sdk: ReturnType<typeof setup>['sdk']): string[] {
  const same = (a: unknown, b: unknown) =>
    JSON.stringify(a) === JSON.stringify(b);
  return (sdk.createPictureElement as jest.Mock).mock.calls.map(
    ([path, rect]) => {
      const tile = /wtile-([a-z]+-[a-z]+)-/.exec(path)?.[1];
      if (tile) {
        const key = Object.keys(layout.tileRects).find(k =>
          same(layout.tileRects[k], rect),
        );
        return `${tile} ${key}`;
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
        `/MyStyle/SupernotePuzzles/wordle2-${DATE}-[0-9a-f]{10}\\.png$`,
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
    expect(msg).toBe('Read: PLANT.');
    expect(tilesMade(sdk)).toEqual([
      'solid-light 0-0',
      'solid-dark 0-1',
      'key P present',
      'key L correct',
      'key A absent',
      'key N absent',
      'key T absent',
    ]);
    expect(ctx.lines().join('\n')).toMatch(/8 of 8 found after \(read 1\)/);
    // Tiles, keys and the white hairline, inserted together.
    const [[inserted]] = (sdk.insertPageElements as jest.Mock).mock.calls;
    expect(inserted).toHaveLength(8);
    expect(sdk.recognize).toHaveBeenCalledTimes(1);
    expect((await ctx.store.load(`wordle-${DATE}`, NOTE)).checks).toBe(1);
    expectQuietLog(ctx.lines(), ['PLANT']);
  });

  it('solves on the row that matches and remembers when', async () => {
    const {ctx, sdk} = setup([...row(0, 'PLANT'), ...row(1, 'GLYPH')]);
    const msg = await checkWordle(ctx);
    expect(msg).toMatch(/^Solved in 2!/);
    expect(msg).not.toContain(ANSWER);
    expect(tilesMade(sdk).filter(t => t.startsWith('solid-dark'))).toHaveLength(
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
    const old = tileEl('0-1', 'solid-dark', 50);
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
    const {ctx, sdk} = setup([...row(0, 'PLANT'), old, theirs]);
    expect(await checkWordle(ctx)).toBe('Read: PLANT.');
    const [[nums, created]] = (sdk.batchUpdatePageElements as jest.Mock).mock
      .calls;
    expect(nums).toEqual([50]);
    expect(created).toHaveLength(8);
  });

  it('finds its earlier marks by position though the note reports another path', async () => {
    const {ctx, sdk} = setup(row(0, 'PLANT'));
    await checkWordle(ctx);
    const first = (sdk.insertPageElements as jest.Mock).mock.calls[0][0].length;
    await checkWordle(ctx);
    const [[nums, created]] = (sdk.batchUpdatePageElements as jest.Mock).mock
      .calls;
    // Every mark from the first CHECK is replaced: nothing piles up.
    expect(nums).toHaveLength(first);
    expect(created).toHaveLength(first);
    const log = ctx.lines().join('\n');
    expect(log).toMatch(
      /"ours":7,"folder":"\/note\/cache","keepsOurName":false/,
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
    // Tiles only: a version 1 page has no keyboard.
    expect(
      (sdk.createPictureElement as jest.Mock).mock.calls.map(([p]) =>
        /wtile-/.test(p),
      ),
    ).toEqual([true, true]);
  });

  it('reads the page again when the first read after writing comes back short', async () => {
    let writes = 0;
    let shortRead = false;
    const page = row(0, 'PLANT');
    const live = livePage(page);
    const {ctx} = setup(page, {
      insertPageElements: async (created: ElementLike[]) => {
        writes += 1;
        shortRead = true;
        return live.insertPageElements(created);
      },
      getElements: async () => {
        if (shortRead && writes > 0) {
          // Only the reads after the write: the stable scan before it reads twice.
          shortRead = false;
          return ok([]);
        }
        return live.getElements();
      },
    });
    expect(await checkWordle(ctx)).toBe('Read: PLANT.');
    expect(ctx.lines().join('\n')).toMatch(/0 of 8 found after \(read 1\)/);
    expect(ctx.lines().join('\n')).toMatch(/8 of 8 found after \(read 2\)/);
  });

  it('says so when the tiles did not all land', async () => {
    const {ctx} = setup(row(0, 'PLANT'), {
      insertPageElements: async () => ok(true), // reports ok, adds nothing
    });
    expect(await checkWordle(ctx)).toMatch(
      /may not have landed; tap CHECK again/,
    );
  });

  it('writes nothing if a tile cannot be made', async () => {
    const {ctx, sdk} = setup(row(0, 'PLANT'), {
      createPictureElement: async () => fail(500, 'no'),
    });
    expect(await checkWordle(ctx)).toMatch(/Couldn't update the shading/);
    expect(sdk.insertPageElements).not.toHaveBeenCalled();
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

  it('tidies the REVEAL tap mark and leaves the tiles and keys alone', async () => {
    const reveal = layout.page.zones.find(z => z.id === 'REVEAL')!.rect;
    const dot = strokeIn({
      left: reveal.left + 100,
      top: reveal.top + 40,
      right: reveal.left + 120,
      bottom: reveal.top + 60,
    });
    const {ctx, sdk} = setup([
      dot,
      tileEl('0-1', 'solid-dark', 50),
      tileEl('0-0', 'solid-light', 52),
    ]);
    expect(await tidyWordleTapMarks(ctx, NOTE)).toBe('Tidied the tap marks.');
    expect(sdk.createPictureElement).not.toHaveBeenCalled();
    const [[nums, created]] = (sdk.batchUpdatePageElements as jest.Mock).mock
      .calls;
    expect(nums).toEqual([dot.numInPage]);
    expect(created).toHaveLength(1); // the hairline
  });

  it('leaves the page alone with no tap mark, or when another note is open', async () => {
    const {ctx, sdk} = setup([tileEl('0-1', 'solid-dark', 50)]);
    expect(await tidyWordleTapMarks(ctx, NOTE)).toBe('No tap marks to tidy.');
    expect(await tidyWordleTapMarks(ctx, `${ROOT}/Note/Other.note`)).toMatch(
      /different note/,
    );
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
    expect(sdk.insertPageElements).not.toHaveBeenCalled();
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
    const {ctx, sdk} = setup([...row(0, 'PLANT')], {
      recognize: async (els: Tagged[]) =>
        ok(els.map(e => (rewritten && e.tag === 'A' ? 'O' : e.tag)).join('')),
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

  it("doesn't save over a state it couldn't load", async () => {
    const {ctx} = setup(row(0, 'PLANT'));
    const save = jest.spyOn(ctx.store, 'save');
    jest.spyOn(ctx.store, 'load').mockRejectedValue(new Error('io'));
    expect(await checkWordle(ctx)).toBe('Read: PLANT.');
    expect(save).not.toHaveBeenCalled();
  });

  it('says why REVEAL did nothing', async () => {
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
