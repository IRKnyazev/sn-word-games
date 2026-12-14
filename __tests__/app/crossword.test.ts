/**
 * The NYT daily Crossword (owner, 2026-12-13): a grid page and clue pages.
 * Invented puzzles only (helpers/daily.ts), served as if they were the
 * NYT's daily feed.
 */
import {checkPuzzle, puzzleIdFromTemplate} from '../../src/app/mini';
import {gameOfTemplate} from '../../src/app/games';
import {startEarlier, startTodaysCrossword} from '../../src/app/today';
import {miniLayout} from '../../src/layout/mini';
import {buildGridPuzzle} from '../../src/model/grid';
import {parseMiniFeed} from '../../src/nyt/mini';
import {
  clearPuzzleCache,
  loadPuzzle,
  parseNytId,
} from '../../src/puzzles/repository';
import {gameNoteOf} from '../../src/sdk/paths';
import type {ElementLike, Fetcher} from '../../src/sdk/types';
import {fakeSdk, ok, strokeIn, testContext} from '../helpers/fakes';
import {dailyDef} from '../helpers/daily';
import {feedFrom} from '../helpers/feed';

const DATE = '2026-11-27';
const ID = `nyt-daily-${DATE}`;
const PRIVATE = '/data/user/0/host/files/plugins/x';
const NOTE = `/storage/emulated/0/Document/Games/Daily Puzzles/${DATE}/Crossword.note`;
const DEF = dailyDef(15);

function setup(
  extra: Record<string, (...a: any[]) => unknown> = {},
  def = DEF,
) {
  const urls: string[] = [];
  const fetch: Fetcher = async url => {
    urls.push(url);
    return {
      status: 200,
      contentType: 'application/json',
      url,
      text: async () => JSON.stringify(feedFrom(def, DATE)),
    };
  };
  // The note's pages as the device would list them: the grid, then the
  // clue pages added.
  const pages: string[] = [];
  const sdk = fakeSdk({
    getPluginDirPath: async () => ok(PRIVATE),
    createNote: jest.fn(async (params: {template: string}) => {
      pages.splice(0, pages.length, params.template);
      return ok(true);
    }),
    insertNotePage: jest.fn(
      async (params: {page: number; template: string}) => {
        pages.splice(params.page, 0, params.template);
        return ok(true);
      },
    ),
    getNoteTotalPageNum: async () => ok(pages.length),
    getNotePageTemplate: async (_: string, i: number) =>
      ok({
        name: `user_${(pages[i] ?? '')
          .split('/')
          .pop()!
          .replace(/\.png$/, '')}`,
        md5: 'x',
      }),
    ...extra,
  });
  const ctx = testContext(sdk, {fetch});
  return {ctx, sdk, urls, pages, files: ctx.files as any};
}

beforeEach(() => clearPuzzleCache());

describe('the Crossword is a puzzle kind of its own', () => {
  it('names its id, note and pages', () => {
    expect(parseNytId(ID)).toEqual({date: DATE, kind: 'daily'});
    expect(gameNoteOf(NOTE)).toEqual({
      game: 'Crossword',
      key: DATE,
      old: false,
    });
    expect(puzzleIdFromTemplate(`user_daily-${ID}-0123456789`)).toBe(ID);
    expect(gameOfTemplate(`user_daily-${ID}-0123456789`)).toBe('mini');
    // A clue page is no puzzle page: CHECK's and REVEAL's spots are page there.
    expect(
      puzzleIdFromTemplate(`user_xwclues-${DATE}-p1-0123456789`),
    ).toBeNull();
    expect(gameOfTemplate(`user_xwclues-${DATE}-p1-0123456789`)).toBeNull();
  });
});

describe("Today's Crossword (owner, 2026-12-13; invented)", () => {
  it('fetches daily.json, makes the grid page, adds the clue page and opens the grid', async () => {
    const {ctx, sdk, urls, pages, files} = setup();
    const msg = await startTodaysCrossword(ctx);
    expect(msg).toBe(
      'The Crossword · Friday, November 27, 2026: write your answers, then tap CHECK. The clues are on the next page.',
    );
    expect(urls).toEqual([expect.stringMatching(/\/puzzle\/daily\.json$/)]);
    expect(files.written.has(`${PRIVATE}/nyt/daily-${DATE}.json`)).toBe(true);
    const [[params]] = (sdk.createNote as jest.Mock).mock.calls;
    expect(params.notePath).toBe(NOTE);
    expect(params.template).toMatch(
      new RegExp(`/MyStyle/SupernotePuzzles/daily-${ID}-[0-9a-f]{10}\\.png$`),
    );
    expect(sdk.insertNotePage).toHaveBeenCalledWith({
      notePath: NOTE,
      page: 1,
      template: expect.stringMatching(
        new RegExp(
          `/MyStyle/SupernotePuzzles/xwclues-${DATE}-p1-[0-9a-f]{10}\\.png$`,
        ),
      ),
    });
    expect(pages).toHaveLength(2);
    expect(sdk.openNote).toHaveBeenCalledWith(NOTE, 0);
    const log = ctx.lines().join('\n');
    expect(log).toMatch(/clue pages added.*"pages":1/);
    expect(log).toMatch(/grid page.*"page":0/);
    // No clue text or answer in the log.
    for (const t of Object.values(DEF.across).slice(0, 5)) {
      expect(log).not.toContain(t);
    }
    expect(log).not.toContain(DEF.rows[0]);
  });

  it('opens the grid page wherever the device put it', async () => {
    const {ctx, sdk, pages} = setup();
    // As if inserting put the clue page first.
    (sdk.insertNotePage as jest.Mock).mockImplementation(
      async (params: {template: string}) => {
        pages.unshift(params.template);
        return ok(true);
      },
    );
    await startTodaysCrossword(ctx);
    expect(sdk.openNote).toHaveBeenCalledWith(NOTE, 1);
  });

  it("still opens the grid when the clue page can't be added, and says how to see the clues", async () => {
    const {ctx, sdk} = setup({
      insertNotePage: async () => ({
        ok: false,
        code: 105,
        message: 'some message naming /storage/emulated/0/Document/x',
        ms: 1,
      }),
    });
    const msg = await startTodaysCrossword(ctx);
    expect(msg).toMatch(
      /The clue pages couldn't be added: tap a square's number to see its clues\.$/,
    );
    expect(sdk.openNote).toHaveBeenCalledWith(NOTE, 0);
    const log = ctx.lines().join('\n');
    expect(log).toMatch(/clue page not added.*"code":105/);
    expect(log).not.toContain('Document/x');
  });

  it('reopens its note without adding pages again', async () => {
    const {ctx, sdk, files, pages} = setup();
    await startTodaysCrossword(ctx);
    files.written.set(NOTE, '');
    (sdk.insertNotePage as jest.Mock).mockClear();
    (sdk.createNote as jest.Mock).mockClear();
    await startTodaysCrossword(ctx);
    expect(sdk.createNote).not.toHaveBeenCalled();
    expect(sdk.insertNotePage).not.toHaveBeenCalled();
    expect(pages).toHaveLength(2);
  });

  it('plays a Sunday-sized grid too', async () => {
    const {ctx, sdk, pages} = setup({}, dailyDef(21));
    expect(await startTodaysCrossword(ctx)).toMatch(/tap CHECK/);
    expect(sdk.createNote).toHaveBeenCalled();
    expect(pages.length).toBeGreaterThanOrEqual(2);
  });

  it("plays another day's from the calendar", async () => {
    const {ctx, urls} = setup();
    ctx.date = () => new Date(2026, 11, 13, 9, 0, 0);
    expect(await startEarlier(ctx, 'daily', DATE)).toMatch(/tap CHECK/);
    expect(urls).toEqual([
      expect.stringMatching(new RegExp(`/puzzle/daily/${DATE}\\.json$`)),
    ]);
  });
});

describe('CHECK on a Crossword (invented)', () => {
  const puzzle = buildGridPuzzle(parseMiniFeed(feedFrom(DEF, DATE), 'daily'));
  const layout = miniLayout(puzzle);
  const strokes: (ElementLike & {tag?: string})[] = layout.page.cells.map(c =>
    strokeIn(c.rect, {tag: c.expected}),
  );
  const onPage = {
    getCurrentFilePath: async () => ok(NOTE),
    getCurrentPageNum: async () => ok(0),
    getNotePageTemplate: async () =>
      ok({name: `user_daily-${ID}-0123456789`, md5: 'x'}),
    getElements: async () => ok(strokes),
    recognize: async (els: (ElementLike & {tag?: string})[]) =>
      ok(els.map(e => e.tag).join('')),
  };

  it('reads, asks and solves a correctly filled 15×15', async () => {
    const {ctx, sdk} = setup(onPage);
    expect(await checkPuzzle(ctx)).toMatch(/^Solved!/);
    const [[text]] = (sdk.confirm as jest.Mock).mock.calls;
    expect(
      text.split('\n').filter((l: string) => l.split(' ').length === 15),
    ).toHaveLength(15);
    expect(await loadPuzzle(ctx, ID)).not.toBeNull();
  });

  it('says nothing about the clue page: its CHECK spot is just page', async () => {
    const {ctx} = setup({
      ...onPage,
      getNotePageTemplate: async () =>
        ok({name: `user_xwclues-${DATE}-p1-0123456789`, md5: 'x'}),
    });
    expect(await checkPuzzle(ctx)).toBe('This page is not a puzzle.');
  });
});
