import {
  checkPuzzle,
  currentPuzzlePage,
  puzzleIdFromTemplate,
} from '../../src/app/mini';
import {MAKE_FROM_A_NOTE} from '../../src/app/notes';
import {startTodaysMini} from '../../src/app/today';
import {miniLayout} from '../../src/layout/mini';
import {buildGridPuzzle, type GridPuzzleDef} from '../../src/model/grid';
import {longDate, parseMiniFeed} from '../../src/nyt/mini';
import {clockTime, crosswordReleaseUtc} from '../../src/nyt/release';
import {clearPuzzleCache, loadPuzzle} from '../../src/puzzles/repository';
import {localDate} from '../../src/sdk/paths';
import type {ElementLike, Fetcher} from '../../src/sdk/types';
import {fail, fakeSdk, ok, strokeIn, testContext} from '../helpers/fakes';
import {feedFrom} from '../helpers/feed';

// An invented puzzle (our own words), served as if it were the NYT feed.
const DEF: GridPuzzleDef = {
  id: 'x',
  title: 'x',
  byline: 'x',
  rows: ['CAT#', 'ARE#', 'TENT', '#SEA'],
  across: {
    1: 'Purring pet',
    4: 'Exist',
    5: 'Camping shelter',
    7: 'Big blue water',
  },
  down: {1: 'Pet that purrs', 2: 'Region', 3: 'Spelled-out 10', 6: 'Ocean'},
};
let DATE = '2026-11-29';
const PRIVATE = '/data/user/0/host/files/plugins/x';
const NOTE =
  '/storage/emulated/0/Document/Games/Daily Puzzles/2026-11-29/Mini.note';
const OLD_NOTE =
  '/storage/emulated/0/Note/SupernotePuzzles/Mini - nyt-2026-11-29.note';

function setup(
  opts: {
    respond?: (h: Record<string, string>) => {status: number; body: string};
    token?: boolean;
    offline?: boolean;
    extra?: Record<string, (...a: any[]) => unknown>;
  } = {},
) {
  const calls: Record<string, string>[] = [];
  const fetch: Fetcher = async (url, _ms, headers = {}) => {
    calls.push({...headers});
    if (opts.offline) {
      const e = new Error('request failed');
      e.name = 'NetworkError';
      throw e;
    }
    const r = opts.respond
      ? opts.respond({...headers})
      : {status: 200, body: JSON.stringify(feedFrom(DEF, DATE))};
    return {
      status: r.status,
      contentType: 'application/json',
      url,
      text: async () => r.body,
    };
  };
  const sdk = fakeSdk({
    getPluginDirPath: async () => ok(PRIVATE),
    ...opts.extra,
  });
  const ctx = testContext(sdk, {fetch});
  if (opts.token) {
    (ctx.files as any).written.set(
      `${PRIVATE}/secrets/nyt-s`,
      'inventedTokenValue0123456789abc',
    );
  }
  return {ctx, sdk, calls, files: ctx.files as any};
}

beforeEach(() => {
  clearPuzzleCache();
  DATE = '2026-11-29';
});

describe("Today's Mini", () => {
  it('fetches, keeps the feed privately, draws the page, makes the note and opens it', async () => {
    const {ctx, sdk, files} = setup();
    const msg = await startTodaysMini(ctx);
    expect(msg).toBe(
      'The Mini · Sunday, November 29, 2026: write your answers, then tap CHECK.',
    );
    const [[params]] = (sdk.createNote as jest.Mock).mock.calls;
    expect(params.notePath).toBe(NOTE);
    expect(params.template).toMatch(
      /\/MyStyle\/SupernotePuzzles\/mini-nyt-2026-11-29-[0-9a-f]{10}\.png$/,
    );
    // The page name the device reports leads back to the puzzle.
    const name = `user_${params.template
      .split('/')
      .pop()
      .replace(/\.png$/, '')}`;
    expect(puzzleIdFromTemplate(name)).toBe('nyt-2026-11-29');
    expect(files.written.has(`${PRIVATE}/nyt/mini-2026-11-29.json`)).toBe(true);
    expect(sdk.openNote).toHaveBeenCalledWith(NOTE, 0);
    expect((await ctx.store.load('nyt-2026-11-29', NOTE)).checks).toBe(0);
  });

  it('never logs clue text or answers', async () => {
    const {ctx} = setup();
    await startTodaysMini(ctx);
    const log = ctx.lines().join('\n');
    for (const t of [
      ...Object.values(DEF.across),
      ...Object.values(DEF.down),
      'TENT',
      'SEA',
    ]) {
      expect(log).not.toContain(t);
    }
    expect(log).toMatch(/page drawn/);
  });

  it('reopens the note it already made, without drawing again', async () => {
    const {ctx, sdk, files} = setup();
    files.written.set(NOTE, '');
    await startTodaysMini(ctx);
    expect(sdk.createNote).not.toHaveBeenCalled();
    expect(sdk.openNote).toHaveBeenCalledWith(NOTE, 0);
  });

  it('reopens a note made in the old notes folder, and makes no new one', async () => {
    const {ctx, sdk, files} = setup();
    files.written.set(OLD_NOTE, '');
    await startTodaysMini(ctx);
    expect(sdk.createNote).not.toHaveBeenCalled();
    expect(sdk.openNote).toHaveBeenCalledWith(OLD_NOTE, 0);
  });

  describe("before today's is out (east of New York, in the morning)", () => {
    // Half past midnight UTC: today's (by this clock) isn't out yet, or, west
    // of UTC, came out "soon" ago. The feed is the day before's.
    const NOW = new Date(Date.UTC(2026, 10, 27, 0, 30));
    function early(answer: boolean) {
      const today = localDate(NOW);
      const [y, m, d] = today.split('-').map(Number);
      DATE = localDate(new Date(y, m - 1, d - 1));
      const confirm = jest.fn(async () => ok(answer));
      const s = setup({extra: {confirm}});
      (s.ctx as any).date = () => NOW;
      const at = crosswordReleaseUtc(today);
      const when =
        at > NOW.getTime() ? `at ${clockTime(at)} your time` : 'soon';
      return {...s, confirm, today, when};
    }

    it("says when today's comes out and makes no note on Not now", async () => {
      const {ctx, sdk, confirm, today, when, files} = early(false);
      const msg = await startTodaysMini(ctx);
      expect(msg).toBe(
        `Today's Mini isn't out yet: it comes out ${when}. Tap Today's Mini again then.`,
      );
      const [[asked, yes, no]] = confirm.mock.calls as unknown as [
        string,
        string,
        string,
      ][];
      expect(asked).toContain(
        `Today's Mini (${longDate(today)}) isn't out yet.`,
      );
      expect(asked).toContain(`The NYT puts it out ${when}`);
      const day = longDate(DATE).split(',')[0];
      expect(asked).toContain(`Open ${day}'s Mini instead?`);
      expect([yes, no]).toEqual([`Open ${day}'s`, 'Not now']);
      expect(sdk.createNote).not.toHaveBeenCalled();
      expect(sdk.openNote).not.toHaveBeenCalled();
      expect(files.written.has(`${PRIVATE}/nyt/mini-${DATE}.json`)).toBe(false);
      // The log has the wait, not the clock time (it says where you are).
      const log = ctx.lines().join('\n');
      expect(log).toMatch(/today's Mini isn't out yet/);
      expect(log).not.toContain('your time');
    });

    it("opens the day before's when asked, and says so", async () => {
      const {ctx, sdk, when} = early(true);
      const msg = await startTodaysMini(ctx);
      const day = longDate(DATE).split(',')[0];
      expect(msg).toBe(
        `This is ${day}'s Mini. Today's comes out ${when}.\nThe Mini · ${longDate(
          DATE,
        )}: write your answers, then tap CHECK.`,
      );
      expect((sdk.createNote as jest.Mock).mock.calls[0][0].notePath).toMatch(
        new RegExp(`/Document/Games/Daily Puzzles/${DATE}/Mini\\.note$`),
      );
    });

    it("asks nothing when the feed is today's or newer", async () => {
      const confirm = jest.fn(async () => ok(true));
      const {ctx} = setup({extra: {confirm}});
      await startTodaysMini(ctx);
      expect(confirm).not.toHaveBeenCalled();
    });
  });

  it('names the puzzle by the feed date, not the local date', async () => {
    DATE = '2026-11-28';
    const {ctx, sdk} = setup();
    await startTodaysMini(ctx);
    expect((sdk.createNote as jest.Mock).mock.calls[0][0].notePath).toMatch(
      /\/Document\/Games\/Daily Puzzles\/2026-11-28\/Mini\.note$/,
    );
  });

  it('never sends the token, even if one is stored and the NYT refuses', async () => {
    const respond = () => ({status: 403, body: 'no'});
    const {ctx, calls} = setup({respond, token: true});
    expect(await startTodaysMini(ctx)).toMatch(/can't send it safely yet/);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({'X-Games-Auth-Bypass': 'true'});
  });

  it('keeps the first feed for a date: a later, changed feed never replaces it', async () => {
    const first = setup();
    await startTodaysMini(first.ctx);
    const kept = first.files.written.get(`${PRIVATE}/nyt/mini-2026-11-29.json`);
    clearPuzzleCache();
    const changed = feedFrom(
      {...DEF, across: {...DEF.across, 1: 'Changed clue'}},
      DATE,
    );
    const again = setup({
      respond: () => ({status: 200, body: JSON.stringify(changed)}),
    });
    again.files.written.set(`${PRIVATE}/nyt/mini-2026-11-29.json`, kept);
    await startTodaysMini(again.ctx);
    expect(again.files.written.get(`${PRIVATE}/nyt/mini-2026-11-29.json`)).toBe(
      kept,
    );
  });

  it("makes no note if the feed can't be kept", async () => {
    const {ctx, sdk, files} = setup();
    (files.writeUtf8 as jest.Mock).mockImplementation(async () => {
      throw new Error('ENOSPC');
    });
    expect(await startTodaysMini(ctx)).toMatch(/Couldn't keep today's Mini/);
    expect(sdk.createNote).not.toHaveBeenCalled();
  });

  it('refuses a Mini whose clues do not fit above the buttons', async () => {
    const long =
      'An invented clue long enough to need three lines even at the smallest size the page allows, which is quite long indeed';
    const rows = [
      'ABCDEFG',
      'HIJKLMN',
      'OPQRSTU',
      'VWXYZAB',
      'CDEFGHI',
      'JKLMNOP',
      'QRSTUVW',
    ];
    const big: GridPuzzleDef = {
      id: 'x',
      title: 'x',
      byline: 'x',
      rows,
      across: Object.fromEntries([1, 8, 9, 10, 11, 12, 13].map(n => [n, long])),
      down: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map(n => [n, long])),
    };
    const {ctx, sdk} = setup({
      respond: () => ({status: 200, body: JSON.stringify(feedFrom(big, DATE))}),
    });
    expect(await startTodaysMini(ctx)).toMatch(/more clue text than fits/);
    expect(sdk.createNote).not.toHaveBeenCalled();
  });

  it("works offline from today's kept feed without asking, and says when there is none", async () => {
    // The kept feed is dated 29 Nov; the device's today is 27 Nov.
    const first = setup();
    await startTodaysMini(first.ctx);
    const feed = first.files.written.get(`${PRIVATE}/nyt/mini-2026-11-29.json`);
    clearPuzzleCache();
    const offline = setup({offline: true});
    offline.files.written.set(`${PRIVATE}/nyt/mini-2026-11-29.json`, feed);
    offline.files.written.set(`${PRIVATE}/nyt/latest.txt`, '2026-11-29');
    expect(await startTodaysMini(offline.ctx)).toMatch(/^The Mini/);
    expect(offline.sdk.confirm).not.toHaveBeenCalled();
    const nothing = setup({offline: true});
    expect(await startTodaysMini(nothing.ctx)).toMatch(
      /Couldn't reach the NYT/,
    );
    expect(nothing.sdk.createNote).not.toHaveBeenCalled();
  });

  it("opens today's kept copy without downloading it again (owner, build 1112: 20 s with no internet)", async () => {
    const first = setup();
    await startTodaysMini(first.ctx);
    const feed = first.files.written.get(`${PRIVATE}/nyt/mini-2026-11-29.json`);
    clearPuzzleCache();
    const again = setup();
    again.files.written.set(`${PRIVATE}/nyt/mini-2026-11-29.json`, feed);
    again.files.written.set(`${PRIVATE}/nyt/latest.txt`, '2026-11-29');
    expect(await startTodaysMini(again.ctx)).toMatch(/^The Mini/);
    expect(again.calls).toHaveLength(0);
    expect(again.sdk.confirm).not.toHaveBeenCalled();
    expect(
      again.ctx
        .lines()
        .some(l => l.includes("today's Mini is nyt-2026-11-29 (kept)")),
    ).toBe(true);
  });

  it("downloads when today's kept copy can't be read", async () => {
    const {ctx, calls, files} = setup();
    files.written.set(`${PRIVATE}/nyt/mini-2026-11-29.json`, '{not json');
    files.written.set(`${PRIVATE}/nyt/latest.txt`, '2026-11-29');
    await startTodaysMini(ctx);
    expect(calls).toHaveLength(1);
  });

  describe('offline with only an older one kept (owner, build 1112)', () => {
    const older = async (answer: boolean) => {
      const prev = DATE;
      DATE = '2026-11-25';
      const first = setup();
      try {
        await startTodaysMini(first.ctx);
      } finally {
        DATE = prev;
      }
      const feed = first.files.written.get(
        `${PRIVATE}/nyt/mini-2026-11-25.json`,
      );
      clearPuzzleCache();
      const confirm = jest.fn(async () => ok(answer));
      const s = setup({offline: true, extra: {confirm}});
      s.files.written.set(`${PRIVATE}/nyt/mini-2026-11-25.json`, feed);
      s.files.written.set(`${PRIVATE}/nyt/latest.txt`, '2026-11-25');
      return {...s, confirm};
    };

    it('says why and asks before opening it', async () => {
      const {ctx, sdk, confirm} = await older(true);
      expect(await startTodaysMini(ctx)).toMatch(/^The Mini/);
      const [[asked, yes, no]] = confirm.mock.calls as unknown as [
        [string, string, string],
      ];
      expect(asked).toMatch(/^Couldn't reach the NYT\. Check Wi-Fi/);
      expect(asked).toMatch(
        /Today's Mini \(Friday, November 27, 2026\) isn't on this Supernote yet\. The newest Mini here is Wednesday, November 25, 2026\./,
      );
      expect(yes).toBe("Open Wednesday's");
      expect(no).toBe('Not now');
      expect(sdk.openNote).toHaveBeenCalled();
    });

    it('gives the Wi-Fi advice only when nothing answered', async () => {
      const {ctx, confirm} = await older(false);
      (ctx as any).fetch = async (url: string) => ({
        status: 503,
        contentType: 'text/html',
        url,
        text: async () => '',
      });
      expect(await startTodaysMini(ctx)).toMatch(/^The NYT answered 503/);
      const [[asked]] = confirm.mock.calls as unknown as [[string]];
      expect(asked).not.toMatch(/Wi-Fi/);
    });

    it('opens nothing on Not now, and says so', async () => {
      const {ctx, sdk} = await older(false);
      expect(await startTodaysMini(ctx)).toBe(
        "Couldn't reach the NYT. Check Wi-Fi and try again.\nToday's Mini isn't on this Supernote yet, so nothing was opened.",
      );
      expect(sdk.createNote).not.toHaveBeenCalled();
      expect(sdk.openNote).not.toHaveBeenCalled();
      expect(sdk.closePluginView).not.toHaveBeenCalled();
    });
  });

  it('explains a Mini it cannot play', async () => {
    const rebus = feedFrom(DEF, DATE);
    rebus.body[0].cells[0].answer = 'CA';
    const {ctx, sdk} = setup({
      respond: () => ({status: 200, body: JSON.stringify(rebus)}),
    });
    expect(await startTodaysMini(ctx)).toMatch(/more than one letter/);
    expect(sdk.createNote).not.toHaveBeenCalled();
  });

  it("says over the note where it is when the note won't open", async () => {
    const {ctx, sdk} = setup({extra: {openNote: async () => fail(5)}});
    const msg = await startTodaysMini(ctx);
    expect(msg).toBe(
      'Made "Mini"; open it from Document/Games/Daily Puzzles/2026-11-29.',
    );
    expect(sdk.showDialog).toHaveBeenCalledWith(msg, false);
  });

  it('asks for an open note on 102', async () => {
    const {ctx} = setup({extra: {createNote: async () => fail(102)}});
    expect(await startTodaysMini(ctx)).toBe(MAKE_FROM_A_NOTE);
  });
});

describe('CHECK on an NYT Mini', () => {
  it('finds the puzzle from the kept feed and checks it', async () => {
    const first = setup();
    await startTodaysMini(first.ctx);
    const template = (first.sdk.createNote as jest.Mock).mock.calls[0][0]
      .template;
    const puzzle = buildGridPuzzle({
      ...parseMiniFeed(feedFrom(DEF, DATE)),
      id: 'nyt-2026-11-29',
    });
    const layout = miniLayout(puzzle);
    const strokes: (ElementLike & {tag?: string})[] = layout.page.cells.map(c =>
      strokeIn(c.rect, {tag: c.expected}),
    );
    clearPuzzleCache();
    const sdk = fakeSdk({
      getPluginDirPath: async () => ok(PRIVATE),
      getCurrentFilePath: async () => ok(NOTE),
      getNotePageTemplate: async () =>
        ok({
          name: `user_${template
            .split('/')
            .pop()
            .replace(/\.png$/, '')}`,
        }),
      getElements: async () => ok(strokes),
      recognize: async (els: (ElementLike & {tag?: string})[]) =>
        ok(els.map(e => e.tag).join('')),
    });
    const ctx = testContext(sdk);
    (ctx.files as any).written.set(
      `${PRIVATE}/nyt/mini-2026-11-29.json`,
      first.files.written.get(`${PRIVATE}/nyt/mini-2026-11-29.json`),
    );
    const w = await currentPuzzlePage(ctx);
    expect(typeof w === 'string' ? w : w.puzzle.id).toBe('nyt-2026-11-29');
    expect(await checkPuzzle(ctx)).toMatch(/^Solved!/);
  });

  it('fetches the feed again by date if the kept copy is gone (after an update)', async () => {
    const first = setup();
    await startTodaysMini(first.ctx);
    const template = (first.sdk.createNote as jest.Mock).mock.calls[0][0]
      .template;
    const puzzle = buildGridPuzzle({
      ...parseMiniFeed(feedFrom(DEF, DATE)),
      id: 'nyt-2026-11-29',
    });
    const strokes: (ElementLike & {tag?: string})[] = miniLayout(
      puzzle,
    ).page.cells.map(c => strokeIn(c.rect, {tag: c.expected}));
    clearPuzzleCache();
    const urls: string[] = [];
    const sdk = fakeSdk({
      getPluginDirPath: async () => ok(PRIVATE),
      getCurrentFilePath: async () => ok(NOTE),
      getNotePageTemplate: async () =>
        ok({
          name: `user_${template
            .split('/')
            .pop()
            .replace(/\.png$/, '')}`,
        }),
      getElements: async () => ok(strokes),
      recognize: async (els: (ElementLike & {tag?: string})[]) =>
        ok(els.map(e => e.tag).join('')),
    });
    // A fresh plugin folder: nothing kept.
    const ctx = testContext(sdk, {
      fetch: async url => {
        urls.push(url);
        return {
          status: 200,
          contentType: 'application/json',
          url,
          text: async () => JSON.stringify(feedFrom(DEF, DATE)),
        };
      },
    });
    expect(await checkPuzzle(ctx)).toMatch(/^Solved!/);
    expect(urls).toEqual([expect.stringMatching(/\/mini\/2026-11-29\.json$/)]);
    expect(
      (ctx.files as any).written.has(`${PRIVATE}/nyt/mini-2026-11-29.json`),
    ).toBe(true);
  });
});

describe('loadPuzzle', () => {
  it('never uses a feed kept under another date', async () => {
    const {ctx, files} = setup();
    files.written.set(
      `${PRIVATE}/nyt/mini-2026-11-29.json`,
      JSON.stringify(feedFrom(DEF, '2026-11-30')),
    );
    expect(await loadPuzzle(ctx, 'nyt-2026-11-29')).toBeNull();
    expect(ctx.lines().join('\n')).toMatch(
      /kept feed for nyt-2026-11-29 is nyt-2026-11-30; not used/,
    );
  });

  it('returns null for unknown ids and unreadable feeds, logging no content', async () => {
    const {ctx, files} = setup();
    expect(await loadPuzzle(ctx, 'nope')).toBeNull();
    expect(await loadPuzzle(ctx, 'nyt-2026-11-29')).toBeNull();
    files.written.set(`${PRIVATE}/nyt/mini-2026-11-29.json`, '{"body": [');
    expect(await loadPuzzle(ctx, 'nyt-2026-11-29')).toBeNull();
    expect(ctx.lines().join('\n')).toMatch(
      /couldn't read the kept feed for nyt-2026-11-29: SyntaxError/,
    );
    expect((await loadPuzzle(ctx, 'sample-1'))?.id).toBe('sample-1');
  });
});
