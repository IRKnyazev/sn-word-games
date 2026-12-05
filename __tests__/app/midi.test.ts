import {
  checkPuzzle,
  puzzleIdFromPath,
  puzzleIdFromTemplate,
} from '../../src/app/mini';
import {startTodaysMidi} from '../../src/app/today';
import {miniLayout} from '../../src/layout/mini';
import {buildGridPuzzle} from '../../src/model/grid';
import {FeedError, parseMiniFeed} from '../../src/nyt/mini';
import {clearPuzzleCache, loadPuzzle} from '../../src/puzzles/repository';
import type {ElementLike, Fetcher} from '../../src/sdk/types';
import {fakeSdk, ok, strokeIn, testContext} from '../helpers/fakes';
import {feedFrom} from '../helpers/feed';
import {MIDI_DEF} from '../helpers/midi';

// An invented Midi-sized puzzle served as if it were the NYT's Midi feed.
const DATE = '2026-11-29';
const ID = `nyt-midi-${DATE}`;
const PRIVATE = '/data/user/0/host/files/plugins/x';
const NOTE = `/storage/emulated/0/Note/SupernotePuzzles/Midi - ${ID}.note`;

function setup(extra: Record<string, (...a: any[]) => unknown> = {}) {
  const urls: string[] = [];
  const fetch: Fetcher = async url => {
    urls.push(url);
    return {
      status: 200,
      contentType: 'application/json',
      url,
      text: async () => JSON.stringify(feedFrom(MIDI_DEF, DATE)),
    };
  };
  const sdk = fakeSdk({getPluginDirPath: async () => ok(PRIVATE), ...extra});
  const ctx = testContext(sdk, {fetch});
  return {ctx, sdk, urls, files: ctx.files as any};
}

beforeEach(() => clearPuzzleCache());

describe('the Midi feed', () => {
  it('reads as a Midi: its own id, title and size limit', () => {
    const def = parseMiniFeed(feedFrom(MIDI_DEF, DATE), 'midi');
    expect(def.id).toBe(ID);
    expect(def.kind).toBe('midi');
    expect(def.title).toBe('The Midi · Sunday, November 29, 2026');
    // The same 10-wide feed is too big for a Mini.
    expect(() => parseMiniFeed(feedFrom(MIDI_DEF, DATE))).toThrow(FeedError);
  });
});

describe("Today's Midi", () => {
  it('fetches midi.json, keeps it, draws one page, makes "Midi - …" and opens it', async () => {
    const {ctx, sdk, urls, files} = setup();
    const msg = await startTodaysMidi(ctx);
    expect(msg).toBe(
      'The Midi · Sunday, November 29, 2026: write your answers, then tap CHECK.',
    );
    expect(urls).toEqual([expect.stringMatching(/\/puzzle\/midi\.json$/)]);
    expect(files.written.has(`${PRIVATE}/nyt/midi-${DATE}.json`)).toBe(true);
    const [[params]] = (sdk.createNote as jest.Mock).mock.calls;
    expect(params.notePath).toBe(NOTE);
    expect(params.template).toMatch(
      new RegExp(`/MyStyle/SupernotePuzzles/midi-${ID}-[0-9a-f]{10}\\.png$`),
    );
    const name = `user_${params.template
      .split('/')
      .pop()
      .replace(/\.png$/, '')}`;
    expect(puzzleIdFromTemplate(name)).toBe(ID);
    expect(puzzleIdFromPath(NOTE)).toBe(ID);
    expect(sdk.openNote).toHaveBeenCalledWith(NOTE, 0);
  });

  it('never logs clue text or answers', async () => {
    const {ctx} = setup();
    await startTodaysMidi(ctx);
    const log = ctx.lines().join('\n');
    for (const t of [...Object.values(MIDI_DEF.across)].slice(0, 5)) {
      expect(log).not.toContain(t);
    }
    expect(log).toMatch(/page drawn/);
  });
});

describe('CHECK on a Midi', () => {
  const puzzle = buildGridPuzzle({
    ...parseMiniFeed(feedFrom(MIDI_DEF, DATE), 'midi'),
  });
  const layout = miniLayout(puzzle);
  const strokes: (ElementLike & {tag?: string})[] = layout.page.cells.map(c =>
    strokeIn(c.rect, {tag: c.expected}),
  );
  const onPage = {
    getCurrentFilePath: async () => ok(NOTE),
    getNotePageTemplate: async () =>
      ok({name: `user_midi-${ID}-0123456789`, md5: 'x'}),
    getElements: async () => ok(strokes),
    recognize: async (els: (ElementLike & {tag?: string})[]) =>
      ok(els.map(e => e.tag).join('')),
  };

  it('reads, asks, and solves a correctly filled Midi', async () => {
    const {ctx, sdk, files} = setup(onPage);
    files.written.set(
      `${PRIVATE}/nyt/midi-${DATE}.json`,
      JSON.stringify(feedFrom(MIDI_DEF, DATE)),
    );
    expect(await checkPuzzle(ctx)).toMatch(/^Solved!/);
    // The prompt shows a 10-wide grid as read.
    const [[text]] = (sdk.confirm as jest.Mock).mock.calls;
    expect(
      text.split('\n').filter((l: string) => l.split(' ').length === 10),
    ).toHaveLength(9);
  });

  it('fetches the Midi again by date if an update cleared it', async () => {
    const {ctx, urls} = setup(onPage);
    expect(await checkPuzzle(ctx)).toMatch(/^Solved!/);
    expect(urls).toEqual([
      expect.stringMatching(new RegExp(`/puzzle/midi/${DATE}\\.json$`)),
    ]);
    expect(await loadPuzzle(ctx, ID)).not.toBeNull();
  });
});
