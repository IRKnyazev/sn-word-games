import {
  checkPuzzle,
  currentPuzzlePage,
  midiLayoutFromTemplate,
  puzzleIdFromPath,
  puzzleIdFromTemplate,
  recordReveal,
  revealSquares,
  switchClues,
  TAP_DOT_TRIES,
} from '../../src/app/mini';
import {startEarlier, startTodaysMidi} from '../../src/app/today';
import {clueStrikes, strikeZone} from '../../src/games/ticks';
import {
  miniLayout,
  planMidiPanel,
  revealedLetterRect,
  themeRect,
} from '../../src/layout/mini';
import {buildGridPuzzle} from '../../src/model/grid';
import {FeedError, parseMiniFeed} from '../../src/nyt/mini';
import {clearPuzzleCache, loadPuzzle} from '../../src/puzzles/repository';
import type {ElementLike, Fetcher} from '../../src/sdk/types';
import {
  fakeSdk,
  ok,
  strokeIn,
  strokeWithPoints,
  testContext,
} from '../helpers/fakes';
import {feedFrom} from '../helpers/feed';
import {MIDI_DEF} from '../helpers/midi';

// An invented Midi-sized puzzle served as if it were the NYT's Midi feed.
const DATE = '2026-11-29';
const ID = `nyt-midi-${DATE}`;
const PRIVATE = '/data/user/0/host/files/plugins/x';
const NOTE = `/storage/emulated/0/Document/Games/Daily Puzzles/${DATE}/Midi.note`;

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
  it('fetches midi.json, keeps it, draws one page, makes Games/<date>/Midi.note and opens it', async () => {
    const {ctx, sdk, urls, files} = setup();
    const msg = await startTodaysMidi(ctx);
    // The note isn't current in this fake, so the Across list waits for a tab.
    expect(msg).toBe(
      'Tap ACROSS or DOWN to show the clues.\nThe Midi · Sunday, November 29, 2026: write your answers, then tap CHECK.',
    );
    // The menu is closed by then: the tap is asked for over the note.
    expect(sdk.showDialog).toHaveBeenCalledWith(
      'Tap ACROSS or DOWN to show the clues.\n',
      true,
    );
    expect(urls).toEqual([expect.stringMatching(/\/puzzle\/midi\.json$/)]);
    expect(files.written.has(`${PRIVATE}/nyt/midi-${DATE}.json`)).toBe(true);
    const [[params]] = (sdk.createNote as jest.Mock).mock.calls;
    expect(params.notePath).toBe(NOTE);
    // The name records the layout printed (square size, clue style).
    expect(params.template).toMatch(
      new RegExp(
        `/MyStyle/SupernotePuzzles/midi-L3c\\d+s\\d-${ID}-[0-9a-f]{10}\\.png$`,
      ),
    );
    const name = `user_${params.template
      .split('/')
      .pop()
      .replace(/\.png$/, '')}`;
    expect(puzzleIdFromTemplate(name)).toBe(ID);
    const plan = planMidiPanel(
      buildGridPuzzle(parseMiniFeed(feedFrom(MIDI_DEF, DATE), 'midi')),
    );
    expect(midiLayoutFromTemplate(name)).toEqual({
      version: 3,
      cell: plan.cell,
      style: plan.styleIndex,
    });
    expect(puzzleIdFromPath(NOTE)).toBe(ID);
    expect(sdk.openNote).toHaveBeenCalledWith(NOTE, 0);
  });

  it('reopens its note without laying the list in again (owner, build 1115: the marks doubled)', async () => {
    const {ctx, sdk, files} = setup({
      getCurrentFilePath: async () => ok(NOTE),
    });
    files.written.set(NOTE, '');
    const msg = await startTodaysMidi(ctx);
    expect(sdk.createNote).not.toHaveBeenCalled();
    expect(sdk.openNote).toHaveBeenCalledWith(NOTE, 0);
    expect(msg).toBe(
      'The Midi · Sunday, November 29, 2026: write your answers, then tap CHECK.',
    );
    expect(sdk.getElements).not.toHaveBeenCalled();
    expect(sdk.insertPageElements).not.toHaveBeenCalled();
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
  });

  describe("the theme's picture (owner, build 1115; invented)", () => {
    const PIC = 'https://static01.nyt.com/sp-media/0123456789abcdef';
    const w = MIDI_DEF.rows[0].length;
    const h = MIDI_DEF.rows.length;
    const themedFeed = () => {
      const f = feedFrom(MIDI_DEF, DATE);
      f.title = 'Invented Theme';
      f.assets = [{uri: PIC}];
      f.body[0].board = `<svg viewBox="0 0 ${w * 50 + 6} ${h * 50 + 6}"></svg>`;
      f.body[0].overlays = {beforeStart: 1};
      return f;
    };
    function themed(status = 200) {
      let open = '/storage/emulated/0/Note/Other.note';
      const fetch: Fetcher = async url => ({
        status: 200,
        contentType: 'application/json',
        url,
        text: async () => JSON.stringify(themedFeed()),
      });
      const sdk = fakeSdk({
        getPluginDirPath: async () => ok(PRIVATE),
        getCurrentFilePath: async () => ok(open),
        openNote: jest.fn(async (path: string) => {
          open = path;
          return ok(undefined);
        }),
      });
      const ctx = testContext(sdk, {fetch});
      const files = ctx.files as any;
      files.download = jest.fn(async (_u: string, to: string) => {
        files.written.set(to, 'png');
        return {status, bytes: status === 200 ? 40_000 : 0};
      });
      return {ctx, sdk, files};
    }

    it('downloads it once and lays it over the grid of a new note, keeping its address out of the log', async () => {
      const {ctx, sdk, files} = themed();
      const msg = await startTodaysMidi(ctx);
      expect(msg).toMatch(/write your answers, then tap CHECK\.$/);
      expect(files.download).toHaveBeenCalledWith(
        PIC,
        expect.stringMatching(
          /\/MyStyle\/SupernotePuzzles\/theme-[0-9a-f]{10}\.png\.part$/,
        ),
        expect.any(Number),
      );
      const calls = (sdk.createPictureElement as jest.Mock).mock.calls.filter(
        ([p]) => /\/theme-/.test(p),
      );
      // Twice, one over the other (build 1117: "a little too transparent").
      expect(calls).toHaveLength(2);
      const [[path, rect], [path2, rect2]] = calls;
      expect(path).toMatch(/\/theme-[0-9a-f]{10}\.png$/);
      expect([path2, rect2]).toEqual([path, rect]);
      const p = buildGridPuzzle(parseMiniFeed(themedFeed(), 'midi'));
      expect(rect).toEqual(themeRect(miniLayout(p), p));
      const inserts = (sdk.insertPageElements as jest.Mock).mock.calls;
      expect(inserts[inserts.length - 1][0]).toHaveLength(2);
      expect(ctx.lines().join('\n')).toMatch(
        /theme picture.*"placed":true,"layers":2/,
      );
      const log = ctx.lines().join('\n');
      expect(log).not.toContain('sp-media');
      expect(log).not.toContain('0123456789abcdef');
      expect(log).not.toContain('Invented Theme');
    });

    it("prints the theme's name under the title", async () => {
      const p = buildGridPuzzle(parseMiniFeed(themedFeed(), 'midi'));
      expect(
        miniLayout(p).page.shapes.some(
          sh =>
            sh.kind === 'text' && sh.text.startsWith('Theme: Invented Theme ·'),
        ),
      ).toBe(true);
    });

    it("makes the game all the same when the picture can't be had, and doesn't place it on a reopen", async () => {
      const {ctx, sdk, files} = themed(404);
      expect(await startTodaysMidi(ctx)).toMatch(/tap CHECK\.$/);
      expect(ctx.lines().join('\n')).toMatch(
        /theme picture: not downloaded.*404/,
      );
      expect(
        [...files.written.keys()].some((k: string) => /theme-/.test(k)),
      ).toBe(false);
      (files.download as jest.Mock).mockClear();
      files.written.set(NOTE, '');
      await startTodaysMidi(ctx);
      expect(files.download).not.toHaveBeenCalled();
      expect(
        (sdk.createPictureElement as jest.Mock).mock.calls.filter(([p]) =>
          /\/theme-/.test(p),
        ),
      ).toEqual([]);
    });

    describe('Earlier day (owner, 2026-12-13: to play a themed Midi again)', () => {
      // Two weeks after the invented puzzle's date.
      const later = (ctx: {date: () => Date}) => {
        ctx.date = () => new Date(2026, 11, 13, 9, 0, 0);
      };

      it("fetches that date's Midi by date and makes its note, picture and all", async () => {
        const {ctx, sdk, files} = themed();
        later(ctx);
        const urls: string[] = [];
        const fetch = ctx.fetch;
        ctx.fetch = async (url: string, ms: number, headers?: any) => {
          urls.push(url);
          return fetch(url, ms, headers);
        };
        const msg = await startEarlier(ctx, 'midi', DATE);
        expect(msg).toMatch(/write your answers, then tap CHECK\.$/);
        expect(urls).toEqual([
          expect.stringMatching(new RegExp(`/puzzle/midi/${DATE}\\.json$`)),
        ]);
        expect(files.written.has(`${PRIVATE}/nyt/midi-${DATE}.json`)).toBe(
          true,
        );
        const [[params]] = (sdk.createNote as jest.Mock).mock.calls;
        expect(params.notePath).toBe(NOTE);
        expect(sdk.openNote).toHaveBeenCalledWith(NOTE, 0);
        expect(files.download).toHaveBeenCalledTimes(1);
        expect(
          (sdk.createPictureElement as jest.Mock).mock.calls.filter(([p]) =>
            /\/theme-/.test(p),
          ),
        ).toHaveLength(2);
        const log = ctx.lines().join('\n');
        expect(log).toMatch(/earlier Midi.*"date":"2026-11-29"/);
        expect(log).not.toContain('Invented Theme');
      });

      it('uses the copy kept on the Supernote without fetching', async () => {
        const {ctx, sdk, urls, files} = setup();
        later(ctx);
        await startTodaysMidi(ctx);
        files.written.delete(NOTE);
        (sdk.createNote as jest.Mock).mockClear();
        await startEarlier(ctx, 'midi', DATE);
        expect(urls).toHaveLength(1);
        expect(sdk.createNote).toHaveBeenCalledTimes(1);
        expect(ctx.lines().join('\n')).toMatch(
          new RegExp(`Midi ${ID} is kept`),
        );
      });

      it("reopens that date's note as it is", async () => {
        const {ctx, sdk, files} = themed();
        later(ctx);
        files.written.set(NOTE, '');
        await startEarlier(ctx, 'midi', DATE);
        expect(sdk.createNote).not.toHaveBeenCalled();
        expect(sdk.openNote).toHaveBeenCalledWith(NOTE, 0);
        expect(files.download).not.toHaveBeenCalled();
      });

      it("refuses another day's feed and a day that hasn't come", async () => {
        const {ctx, sdk} = setup();
        later(ctx);
        expect(await startEarlier(ctx, 'midi', '2026-11-28')).toBe(
          "The NYT sent another day's Midi instead of the one for Saturday, November 28, 2026, so nothing was opened.",
        );
        expect(await startEarlier(ctx, 'midi', '2026-12-14')).toBe(
          "There's no Midi for that day yet.",
        );
        expect(sdk.createNote).not.toHaveBeenCalled();
      });

      it("says why when it can't be fetched", async () => {
        const {ctx, sdk} = setup();
        later(ctx);
        ctx.fetch = async () => ({
          status: 404,
          contentType: 'text/html',
          url: 'https://www.nytimes.com/x',
          text: async () => '',
        });
        expect(await startEarlier(ctx, 'midi', DATE)).toBe(
          "The NYT answered 404. Try again later.\nThe Midi for Sunday, November 29, 2026 isn't on this Supernote, so nothing was opened.",
        );
        expect(sdk.createNote).not.toHaveBeenCalled();
      });
    });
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

describe('a Midi keeps the layout it was printed with', () => {
  it('CHECK uses the square size and style named in the template', async () => {
    const {ctx, files} = setup({
      getCurrentFilePath: async () => ok(NOTE),
      getNotePageTemplate: async () =>
        ok({name: `user_midi-L1c110s0-${ID}-0123456789`, md5: 'x'}),
    });
    files.written.set(
      `${PRIVATE}/nyt/midi-${DATE}.json`,
      JSON.stringify(feedFrom(MIDI_DEF, DATE)),
    );
    const w = await currentPuzzlePage(ctx);
    if (typeof w === 'string') {
      throw new Error(w);
    }
    const r = w.layout.page.cells[0].rect;
    expect(r.right - r.left).toBe(110);
  });

  it('old Mini template names still name their puzzle', () => {
    expect(puzzleIdFromTemplate('user_mini-nyt-2026-11-29-0123456789')).toBe(
      'nyt-2026-11-29',
    );
    expect(midiLayoutFromTemplate('user_mini-nyt-2026-11-29-0123456789')).toBe(
      null,
    );
  });
});

describe('switching the Midi clue list (one list at a time)', () => {
  const puzzle = buildGridPuzzle(
    parseMiniFeed(feedFrom(MIDI_DEF, DATE), 'midi'),
  );
  const layout = miniLayout(puzzle);
  const plan = planMidiPanel(puzzle);
  const TEMPLATE = `user_midi-L3c${plan.cell}s${plan.styleIndex}-${ID}-0123456789`;

  /** A page that changes when written to (pictures keep their rect). */
  function livePage(initial: ElementLike[]) {
    const els = [...initial];
    let n = 50_000;
    const add = (created: readonly ElementLike[]) => {
      for (const c of created) {
        els.push({...c, layerNum: 0, numInPage: ++n});
      }
    };
    return {
      els,
      getElements: async () => ok([...els]),
      insertPageElements: async (created: ElementLike[]) => {
        add(created);
        return ok(true);
      },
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
        add(created);
        return ok(true);
      },
      createGeometryElement: async (spec: any) =>
        ok({
          uuid: 'g',
          type: 700,
          geometry: {
            type: spec.type,
            points: spec.points,
            penColor: spec.penColor,
            penType: spec.penType,
          },
        }),
      createPictureElement: async (path: string, rect: unknown) =>
        ok({uuid: 'p', type: 200, picture: {picturePath: path, rect}}),
    };
  }

  function onMidi(strokes: ElementLike[] = []) {
    const live = livePage(strokes);
    const s = setup({
      getCurrentFilePath: async () => ok(NOTE),
      getNotePageTemplate: async () => ok({name: TEMPLATE, md5: 'x'}),
      recognize: async (els: (ElementLike & {tag?: string})[]) =>
        ok(els.map(e => e.tag).join('')),
      getElements: live.getElements,
      insertPageElements: live.insertPageElements,
      batchUpdatePageElements: live.batchUpdatePageElements,
      createGeometryElement: live.createGeometryElement,
      createPictureElement: live.createPictureElement,
    });
    s.files.written.set(
      `${PRIVATE}/nyt/midi-${DATE}.json`,
      JSON.stringify(feedFrom(MIDI_DEF, DATE)),
    );
    return {...s, live};
  }

  const pictures = (els: ElementLike[]) =>
    els.filter(e => e.type === 200).map(e => e.picture!.rect);

  it('lays the list on show into the empty panel and shades its tab', async () => {
    const {ctx, live} = onMidi();
    const cp = layout.cluePanel!;
    expect(cp.version).toBe(3);
    expect(await switchClues(ctx, 'down')).toBe('');
    expect(pictures(live.els)).toEqual([cp.rect, cp.tabs.down.rect]);
    expect(await switchClues(ctx, 'across')).toBe('');
    expect(pictures(live.els)).toEqual([cp.rect, cp.tabs.across.rect]);
  });

  it("removes a pen tap's dot first, in a small write, then shows the list in a write that removes no stroke (builds 1068 and 1073: otherwise the screen kept the old list)", async () => {
    const {ctx, live, sdk} = onMidi();
    const cp = layout.cluePanel!;
    expect(await switchClues(ctx, 'across')).toBe('');
    const down = cp.tabs.down.rect;
    const at = {x: down.left + 150, y: down.top + 60};
    const dot = strokeWithPoints([at, {x: at.x + 3, y: at.y + 2}]);
    live.els.push(dot);
    const batch = sdk.batchUpdatePageElements as jest.Mock;
    batch.mockClear();
    expect(await switchClues(ctx, 'down', {penAt: at})).toBe('');
    expect(batch).toHaveBeenCalledTimes(2);
    const [first, second] = batch.mock.calls;
    // First the dot goes, with only our hairline replaced.
    expect(first[0]).toContain(dot.numInPage);
    expect(first[0]).toHaveLength(2);
    expect(first[1]).toHaveLength(1);
    expect(first[1][0].type).toBe(700);
    // Then Down, removing only our own marks.
    const rects = (els: ElementLike[]) =>
      els.filter(e => e.type === 200).map(e => e.picture!.rect);
    expect(rects(second[1])).toEqual([cp.rect, cp.tabs.down.rect]);
    expect(live.els.some(e => e.type === 0)).toBe(false);
    expect(pictures(live.els)).toEqual([cp.rect, cp.tabs.down.rect]);
    // No dot (a finger tap): one write only.
    batch.mockClear();
    expect(await switchClues(ctx, 'across')).toBe('');
    expect(batch).toHaveBeenCalledTimes(1);
  });

  it('a switch writes the new list and leaves the line marks that stay', async () => {
    const {ctx, live, sdk} = onMidi();
    const cp = layout.cluePanel!;
    expect(await switchClues(ctx, 'across')).toBe('');
    const lines = live.els.filter(e => e.type === 700).length;
    expect(lines).toBeGreaterThan(0);
    const batch = sdk.batchUpdatePageElements as jest.Mock;
    batch.mockClear();
    expect(await switchClues(ctx, 'down')).toBe('');
    const [[, added]] = batch.mock.calls;
    expect(
      (added as ElementLike[])
        .filter(e => e.type === 200)
        .map(e => e.picture!.rect),
    ).toEqual([cp.rect, cp.tabs.down.rect]);
    expect((added as ElementLike[]).filter(e => e.type === 700)).toHaveLength(
      0,
    );
    expect(ctx.lines().join('\n')).toMatch(
      new RegExp(`added 2, kept ${lines}:`),
    );
    expect(pictures(live.els)).toEqual([cp.rect, cp.tabs.down.rect]);
  });

  describe("a pen tap's dot lands late (build 1070: then the screen kept the old list)", () => {
    const dotAt = (p: {x: number; y: number}) =>
      strokeWithPoints([p, {x: p.x + 2, y: p.y + 1}]);

    it('reads again until the dot is there (no timer: build 1073), removes it, then shows the list', async () => {
      const {ctx, live, sdk} = onMidi();
      expect(await switchClues(ctx, 'across')).toBe('');
      const r = layout.cluePanel!.tabs.down.rect;
      const at = {x: r.left + 120, y: r.top + 50};
      // The dot shows up on the third read.
      let reads = 0;
      (sdk.getElements as jest.Mock).mockImplementation(async () => {
        if (++reads === 3) {
          live.els.push(dotAt(at));
        }
        return live.getElements();
      });
      const timer = jest.spyOn(global, 'setTimeout');
      const batch = sdk.batchUpdatePageElements as jest.Mock;
      batch.mockClear();
      expect(await switchClues(ctx, 'down', {penAt: at})).toBe('');
      expect(timer).not.toHaveBeenCalled();
      timer.mockRestore();
      expect(batch).toHaveBeenCalledTimes(2);
      expect(live.els.some(e => e.type === 0)).toBe(false);
      expect(pictures(live.els)).toEqual([
        layout.cluePanel!.rect,
        layout.cluePanel!.tabs.down.rect,
      ]);
      expect(ctx.lines().join('\n')).toMatch(
        /the pen's dot came after \d+ ms \(3 reads\)/,
      );
    });

    it("doesn't take another stroke for the dot, and gives up after a while", async () => {
      const {ctx, live, sdk} = onMidi();
      expect(await switchClues(ctx, 'across')).toBe('');
      const r = layout.cluePanel!.tabs.down.rect;
      live.els.push(dotAt({x: r.left + 20, y: r.top + 20}));
      const reads = (sdk.getElements as jest.Mock).mock.calls.length;
      expect(
        await switchClues(ctx, 'down', {
          penAt: {x: r.left + 200, y: r.top + 90},
        }),
      ).toBe('');
      expect(
        (sdk.getElements as jest.Mock).mock.calls.length - reads,
      ).toBeGreaterThanOrEqual(TAP_DOT_TRIES);
      expect(ctx.lines().join('\n')).toMatch(
        new RegExp(
          `the pen's dot not seen after \\d+ ms \\(${TAP_DOT_TRIES} reads\\)`,
        ),
      );
      // The switch still happens (and the other dot is tidied).
      expect(live.els.some(e => e.type === 0)).toBe(false);
      expect(pictures(live.els)).toEqual([
        layout.cluePanel!.rect,
        layout.cluePanel!.tabs.down.rect,
      ]);
    });

    it('stops waiting after 1.5 s, however few reads', async () => {
      let t = 0;
      const {ctx, sdk} = onMidi();
      ctx.now = () => t;
      expect(await switchClues(ctx, 'across')).toBe('');
      const r = layout.cluePanel!.tabs.down.rect;
      const reads = (sdk.getElements as jest.Mock).mock.calls.length;
      (sdk.getElements as jest.Mock).mockImplementation(async () => {
        t += 800;
        return ok([]);
      });
      await switchClues(ctx, 'down', {penAt: {x: r.left + 100, y: r.top + 50}});
      expect(ctx.lines().join('\n')).toMatch(
        /not seen after 1600 ms \(2 reads\)/,
      );
      expect(
        (sdk.getElements as jest.Mock).mock.calls.length - reads,
      ).toBeLessThan(TAP_DOT_TRIES);
    });

    it('if the dot lands during the write, takes it out and draws the list again', async () => {
      const {ctx, live, sdk} = onMidi();
      expect(await switchClues(ctx, 'across')).toBe('');
      const r = layout.cluePanel!.tabs.down.rect;
      const at = {x: r.left + 120, y: r.top + 50};
      const batch = sdk.batchUpdatePageElements as jest.Mock;
      batch.mockClear();
      batch.mockImplementationOnce(
        async (nums: number[], created: ElementLike[]) => {
          const res = await live.batchUpdatePageElements(nums, created);
          live.els.push(dotAt(at));
          return res;
        },
      );
      expect(await switchClues(ctx, 'down', {penAt: at})).toBe('');
      // The list, then the dot alone, then the list again.
      expect(batch).toHaveBeenCalledTimes(3);
      expect(ctx.lines().join('\n')).toMatch(/landed during it; drawing again/);
      expect(live.els.some(e => e.type === 0)).toBe(false);
      expect(pictures(live.els)).toEqual([
        layout.cluePanel!.rect,
        layout.cluePanel!.tabs.down.rect,
      ]);
    });

    it('a tap that waited behind another switch reads once for its dot (build 1074: 1.2 s lost each time)', async () => {
      const {ctx, live} = onMidi();
      expect(await switchClues(ctx, 'across')).toBe('');
      const r = layout.cluePanel!.tabs.down.rect;
      const at = {x: r.left + 120, y: r.top + 50};
      expect(await switchClues(ctx, 'down', {penAt: at, waited: true})).toBe(
        '',
      );
      expect(ctx.lines().join('\n')).toMatch(
        /the pen's dot not seen after \d+ ms \(1 reads\)/,
      );
      expect(pictures(live.els)).toEqual([
        layout.cluePanel!.rect,
        layout.cluePanel!.tabs.down.rect,
      ]);
    });

    it('a finger tap waits for nothing', async () => {
      const {ctx, sdk} = onMidi();
      expect(await switchClues(ctx, 'across')).toBe('');
      (sdk.getElements as jest.Mock).mockClear();
      expect(await switchClues(ctx, 'down')).toBe('');
      expect(ctx.lines().join('\n')).not.toMatch(/the pen's dot/);
    });
  });

  describe('a note just made', () => {
    it("lays Across in without reading the owner's ticks (build 1073: the first read showed the old note's)", async () => {
      const {ctx, live, sdk} = onMidi();
      const cp = layout.cluePanel!;
      // What a read right after opening can show: strokes from before.
      const stale = [
        strokeWithPoints([
          {x: cp.rect.left + 10, y: cp.rect.top + 10},
          {x: cp.rect.left + 30, y: cp.rect.top + 30},
        ]),
      ];
      (sdk.getElements as jest.Mock).mockImplementationOnce(async () =>
        ok([...stale]),
      );
      expect(await switchClues(ctx, 'across', {fresh: true})).toBe('');
      expect(pictures(live.els)).toEqual([cp.rect, cp.tabs.across.rect]);
      expect(ctx.lines().join('\n')).not.toMatch(/took in/);
    });

    it('waits for the device to report the new note open (build 1105: it still said the Mini)', async () => {
      const {ctx, live, sdk} = onMidi();
      const mini = `/storage/emulated/0/Document/Games/${DATE}/Mini.note`;
      (sdk.getCurrentFilePath as jest.Mock)
        .mockImplementationOnce(async () => ok(mini))
        .mockImplementationOnce(async () => ok(mini));
      expect(
        await switchClues(ctx, 'across', {fresh: true, expectedPath: NOTE}),
      ).toBe('');
      expect(pictures(live.els)).toHaveLength(2);
      expect(ctx.lines().join('\n')).toMatch(
        /the note was reported open after \d+ ms \(3 reads\)/,
      );
    });

    it('lays nothing in while another note is reported open, and says to tap a tab', async () => {
      const {ctx, live, sdk} = onMidi();
      (sdk.getCurrentFilePath as jest.Mock).mockImplementation(async () =>
        ok(`/storage/emulated/0/Document/Games/${DATE}/Mini.note`),
      );
      expect(
        await switchClues(ctx, 'across', {fresh: true, expectedPath: NOTE}),
      ).toBe('Tap ACROSS or DOWN to show the clues.');
      expect(live.els).toHaveLength(0);
      expect(ctx.lines().join('\n')).toMatch(/wasn't reported open/);
    });

    it('reads again when the tick strokes it read are gone at the write', async () => {
      const {ctx, live, sdk} = onMidi();
      expect(await switchClues(ctx, 'across')).toBe('');
      const a1 =
        layout.clueBoxes[
          puzzle.entries.find(e => e.direction === 'across')!.id
        ];
      const ghost = strokeWithPoints([
        {x: a1.left + 6, y: a1.top + 14},
        {x: a1.left + 14, y: a1.bottom - 6},
        {x: a1.right - 4, y: a1.top + 4},
      ]);
      (sdk.getElements as jest.Mock).mockImplementationOnce(async () =>
        ok([...live.els, ghost]),
      );
      expect(await switchClues(ctx, 'down')).toBe('');
      expect(ctx.lines().join('\n')).toMatch(
        /weren't there to take in; reading again/,
      );
      expect(pictures(live.els)).toEqual([
        layout.cluePanel!.rect,
        layout.cluePanel!.tabs.down.rect,
      ]);
    });
  });

  describe("the owner's ticks follow the list", () => {
    const across = puzzle.entries.filter(e => e.direction === 'across');
    const downs = puzzle.entries.filter(e => e.direction === 'down');
    /** A pen tick drawn in a clue's box, overshooting up and right. */
    const tickIn = (id: string) => {
      const b = layout.clueBoxes[id];
      return strokeWithPoints([
        {x: b.left + 4, y: b.top + 18},
        {x: b.left + 14, y: b.bottom - 3},
        {x: b.right + 10, y: b.top - 8},
      ]);
    };
    const greyTicksIn = (els: ElementLike[], id: string) => {
      const b = layout.clueBoxes[id];
      return els.filter(
        e =>
          e.type === 700 &&
          e.geometry!.penColor === 0x9d &&
          e.geometry!.points!.every(
            (q: any) =>
              q.x >= b.left &&
              q.x <= b.right &&
              q.y >= b.top &&
              q.y <= b.bottom,
          ),
      ).length;
    };
    const linesOf = (id: string) =>
      clueStrikes(layout.cluePanel!.clueLines)[id];
    /** The grey lines through a clue: one per printed line when ticked. */
    const struck = (els: ElementLike[], id: string) =>
      els.filter(
        e =>
          e.type === 700 &&
          e.geometry!.penColor === 0x9d &&
          linesOf(id).some(r => {
            const z = strikeZone(r);
            return e.geometry!.points!.every(
              (q: any) =>
                q.x >= z.left &&
                q.x <= z.right &&
                q.y >= z.top &&
                q.y <= z.bottom,
            );
          }),
      ).length;
    const isStruck = (els: ElementLike[], id: string) =>
      struck(els, id) === linesOf(id).length;
    const blackIn = (els: ElementLike[], id: string) => {
      const b = layout.clueBoxes[id];
      return els.filter(
        e =>
          e.type === 700 &&
          e.geometry!.penColor === 0x00 &&
          e.geometry!.points!.every(
            (q: any) =>
              q.x >= b.left &&
              q.x <= b.right &&
              q.y >= b.top &&
              q.y <= b.bottom,
          ),
      ).length;
    };
    const hairlines = (els: ElementLike[]) =>
      els.filter(
        e =>
          e.type === 700 &&
          e.geometry!.penColor === 0xfe &&
          e.geometry!.points![0].x > 1820,
      ).length;

    it('takes the ink ticks off, remembers them on the page, and draws a grey line through them when their list is back', async () => {
      const {ctx, live} = onMidi();
      expect(await switchClues(ctx, 'across')).toBe('');
      const [a1, a2] = [across[0].id, across[1].id];
      live.els.push(tickIn(a1), tickIn(a2));
      expect(await switchClues(ctx, 'down')).toBe('');
      // The ink is gone and nothing shows on the Down list.
      expect(live.els.some(e => e.type === 0)).toBe(false);
      expect(downs.every(e => struck(live.els, e.id) === 0)).toBe(true);
      expect(hairlines(live.els)).toBe(2);
      expect(await switchClues(ctx, 'across')).toBe('');
      expect(isStruck(live.els, a1)).toBe(true);
      expect(isStruck(live.els, a2)).toBe(true);
      expect(struck(live.els, across[2].id)).toBe(0);
      // The boxes stay free for CHECK's tick or cross.
      expect(greyTicksIn(live.els, a1)).toBe(0);
      expect(greyTicksIn(live.els, a2)).toBe(0);
      // A Down tick joins them; Across keeps its own.
      expect(await switchClues(ctx, 'down')).toBe('');
      live.els.push(tickIn(downs[0].id));
      expect(await switchClues(ctx, 'across')).toBe('');
      expect(hairlines(live.els)).toBe(3);
      expect(isStruck(live.els, a1)).toBe(true);
      expect(await switchClues(ctx, 'down')).toBe('');
      expect(isStruck(live.els, downs[0].id)).toBe(true);
    });

    it('a reveal prints its squares in grey and keeps the ticks and the list on show', async () => {
      const {ctx, live} = onMidi();
      const cp = layout.cluePanel!;
      expect(await switchClues(ctx, 'down')).toBe('');
      const d1 = downs[0].id;
      live.els.push(tickIn(d1));
      expect(await switchClues(ctx, 'down')).toBe('');
      expect(isStruck(live.els, d1)).toBe(true);
      // The owner's ink in the first Down entry's squares.
      const cells = downs[0].cells.map(c => ({
        key: `${c.row}-${c.col}`,
        rect: layout.cellRects[c.row][c.col]!,
      }));
      for (const c of cells) {
        live.els.push(strokeIn(c.rect));
      }
      await recordReveal(
        ctx,
        ID,
        NOTE,
        cells.map(c => c.key),
      );
      expect(await revealSquares(ctx, [], NOTE)).toBe(
        'Revealed squares are printed in grey.',
      );
      expect(live.els.some(e => e.type === 0)).toBe(false);
      expect(pictures(live.els)).toEqual(
        expect.arrayContaining([
          cp.rect,
          cp.tabs.down.rect,
          ...cells.map(c => revealedLetterRect(c.rect)),
        ]),
      );
      expect(pictures(live.els)).toHaveLength(2 + cells.length);
      expect(isStruck(live.els, d1)).toBe(true);
      // The tick is still remembered in the margin.
      expect(hairlines(live.els)).toBe(1);
    });

    it('ticking the box again, or erasing the line, unticks the clue', async () => {
      const {ctx, live} = onMidi();
      expect(await switchClues(ctx, 'across')).toBe('');
      const [a1, a2] = [across[0].id, across[1].id];
      live.els.push(tickIn(a1), tickIn(a2));
      expect(await switchClues(ctx, 'across')).toBe('');
      expect(isStruck(live.els, a1)).toBe(true);
      // Tick 1 again; erase the line through 2 (the eraser takes the
      // first printed line's; one is enough).
      live.els.push(tickIn(a1));
      const z = strikeZone(linesOf(a2)[0]);
      const at = live.els.findIndex(
        e =>
          e.type === 700 &&
          e.geometry!.penColor === 0x9d &&
          e.geometry!.points![0].y >= z.top &&
          e.geometry!.points![0].y <= z.bottom &&
          e.geometry!.points![0].x >= z.left &&
          e.geometry!.points![0].x <= z.right,
      );
      expect(at).toBeGreaterThanOrEqual(0);
      live.els.splice(at, 1);
      expect(await switchClues(ctx, 'down')).toBe('');
      expect(hairlines(live.els)).toBe(0);
      expect(await switchClues(ctx, 'across')).toBe('');
      expect(struck(live.els, a1)).toBe(0);
      expect(struck(live.els, a2)).toBe(0);
    });

    it('reads again when a tick it read is gone at the write, so only real ticks are kept', async () => {
      const {ctx, live, sdk} = onMidi();
      expect(await switchClues(ctx, 'across')).toBe('');
      const [a1, a2, a3] = [across[0].id, across[1].id, across[2].id];
      live.els.push(tickIn(a1), tickIn(a2));
      (sdk.getElements as jest.Mock).mockImplementationOnce(async () =>
        ok([...live.els, tickIn(a3)]),
      );
      expect(await switchClues(ctx, 'down')).toBe('');
      expect(ctx.lines().join('\n')).toMatch(
        /1 of 3 tick strokes read earlier weren't found; page left alone/,
      );
      expect(live.els.some(e => e.type === 0)).toBe(false);
      expect(hairlines(live.els)).toBe(2);
      expect(await switchClues(ctx, 'across')).toBe('');
      expect(isStruck(live.els, a1)).toBe(true);
      expect(isStruck(live.els, a2)).toBe(true);
      expect(struck(live.els, a3)).toBe(0);
    });

    it('leaves larger writing in the panel alone', async () => {
      const {ctx, live} = onMidi();
      expect(await switchClues(ctx, 'across')).toBe('');
      const b = layout.clueBoxes[across[0].id];
      const note = strokeWithPoints([
        {x: b.left + 4, y: b.top + 10},
        {x: b.left + 400, y: b.top + 20},
      ]);
      live.els.push(note);
      expect(await switchClues(ctx, 'down')).toBe('');
      expect(live.els).toContain(note);
      expect(hairlines(live.els)).toBe(0);
    });

    it("CHECK takes them in too; CHECK's tick goes in the box, the line stays", async () => {
      const strokes = layout.page.cells.map(c =>
        strokeIn(c.rect, {tag: c.expected}),
      );
      const {ctx, live} = onMidi(strokes);
      expect(await switchClues(ctx, 'across')).toBe('');
      const a1 = across[0].id;
      const tick = tickIn(a1);
      live.els.push(tick);
      expect(await checkPuzzle(ctx)).toMatch(/^Solved!/);
      expect(live.els).not.toContain(tick);
      expect(hairlines(live.els)).toBe(1);
      // Right: CHECK's black tick in the box, and the owner's line.
      expect(greyTicksIn(live.els, a1)).toBe(0);
      expect(blackIn(live.els, a1)).toBe(2);
      expect(isStruck(live.els, a1)).toBe(true);
      // Erasing the line still unticks it, though CHECK's tick stays.
      const z = strikeZone(linesOf(a1)[0]);
      const at = live.els.findIndex(
        e =>
          e.type === 700 &&
          e.geometry!.penColor === 0x9d &&
          e.geometry!.points![0].y >= z.top &&
          e.geometry!.points![0].y <= z.bottom,
      );
      live.els.splice(at, 1);
      expect(await switchClues(ctx, 'across')).toBe('');
      expect(hairlines(live.els)).toBe(0);
      expect(struck(live.els, a1)).toBe(0);
    });

    it('keeps a tick drawn grey in the box by the last build, as a line', async () => {
      const {ctx, live} = onMidi();
      expect(await switchClues(ctx, 'across')).toBe('');
      const a1 = across[0].id;
      live.els.push(tickIn(a1));
      expect(await switchClues(ctx, 'across')).toBe('');
      // Make it look like build 1105's page: a grey tick in the box, no line.
      const kept = live.els.filter(
        e =>
          !(
            e.type === 700 &&
            e.geometry!.penColor === 0x9d &&
            linesOf(a1).some(r => {
              const z = strikeZone(r);
              return (
                e.geometry!.points![0].y >= z.top &&
                e.geometry!.points![0].y <= z.bottom
              );
            })
          ),
      );
      live.els.length = 0;
      const b = layout.clueBoxes[a1];
      live.els.push(
        ...kept,
        ...[
          [
            {x: b.left + 6, y: b.top + 18},
            {x: b.left + 13, y: b.top + 26},
          ],
          [
            {x: b.left + 13, y: b.top + 26},
            {x: b.left + 27, y: b.top + 6},
          ],
        ].map((points, k) => ({
          uuid: `old-${k}`,
          type: 700,
          layerNum: 0,
          numInPage: 90 + k,
          geometry: {
            type: 'straightLine',
            points,
            penColor: 0x9d,
            penType: 10,
            penWidth: 400,
          },
        })),
      );
      expect(greyTicksIn(live.els, a1)).toBe(2);
      expect(await switchClues(ctx, 'across')).toBe('');
      expect(greyTicksIn(live.els, a1)).toBe(0);
      expect(isStruck(live.els, a1)).toBe(true);
      expect(hairlines(live.els)).toBe(1);
    });

    it("runs the line from the clue's number to the end of its text", () => {
      const cp = layout.cluePanel!;
      for (const e of puzzle.entries) {
        const lines = cp.clueLines[e.id];
        const strikes = linesOf(e.id);
        expect(strikes).toHaveLength(lines.length);
        expect(strikes[0].left).toBe(lines[0].runs[0].x);
        lines.forEach((l, i) => {
          const text = l.runs[l.runs.length - 1];
          // Past the start of the text, not past the column.
          expect(strikes[i].right).toBeGreaterThan(text.x + text.size);
          expect(strikes[i].right).toBeLessThan(cp.rect.right);
          // Through the letters, above the baseline.
          expect(strikes[i].top).toBeLessThan(l.baseline);
          expect(strikes[i].top).toBeGreaterThan(l.baseline - text.size);
        });
      }
    });

    it("doesn't switch (or forget the ticks) when the page can't be read", async () => {
      const {ctx, sdk} = onMidi();
      (sdk.getElements as jest.Mock).mockResolvedValue({
        ok: false,
        code: 206,
        message: 'x',
        ms: 1,
      });
      expect(await switchClues(ctx, 'down')).toMatch(/Couldn't read the page/);
      expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
      expect(sdk.insertPageElements).not.toHaveBeenCalled();
    });
  });

  it("doesn't use pure white in the chosen tab (a picture's white is see-through)", () => {
    for (const t of Object.values(layout.cluePanel!.tabs)) {
      for (const sh of t.shapes) {
        expect(
          sh.kind === 'rect' ? sh.fill : sh.kind === 'text' ? sh.grey : 0,
        ).not.toBe(0xff);
      }
    }
  });

  it('a page from the build that printed Across (version 2) only clears its Down pictures', async () => {
    const live = livePage([]);
    const old = `user_midi-L2c${plan.cell}s${plan.styleIndex}-${ID}-0123456789`;
    const v2 = miniLayout(puzzle, undefined, {
      version: 2,
      cell: plan.cell,
      style: plan.styleIndex,
    });
    live.els.push({
      uuid: 'old',
      type: 200,
      layerNum: 0,
      numInPage: 7,
      picture: {picturePath: '/x.png', rect: v2.cluePanel!.rect},
    });
    const {ctx, files} = setup({
      getCurrentFilePath: async () => ok(NOTE),
      getNotePageTemplate: async () => ok({name: old, md5: 'x'}),
      getElements: live.getElements,
      insertPageElements: live.insertPageElements,
      batchUpdatePageElements: live.batchUpdatePageElements,
      createGeometryElement: live.createGeometryElement,
      createPictureElement: live.createPictureElement,
    });
    files.written.set(
      `${PRIVATE}/nyt/midi-${DATE}.json`,
      JSON.stringify(feedFrom(MIDI_DEF, DATE)),
    );
    expect(await switchClues(ctx, 'down')).toMatch(/earlier build/);
    expect(pictures(live.els)).toEqual([]);
  });

  it('CHECK tidies dots pen taps left on the tabs', async () => {
    const strokes = layout.page.cells.map(c =>
      strokeIn(c.rect, {tag: c.expected}),
    );
    const {ctx, live} = onMidi(strokes);
    const cp = layout.cluePanel!;
    const dots = [cp.tabs.across.rect, cp.tabs.down.rect].map(r =>
      strokeWithPoints([
        {x: r.left + 40, y: r.top + 30},
        {x: r.left + 43, y: r.top + 31},
      ]),
    );
    live.els.push(...dots);
    expect(await checkPuzzle(ctx)).toMatch(/^Solved!/);
    for (const d of dots) {
      expect(live.els).not.toContain(d);
    }
  });

  it('CHECK keeps Down on show, with ticks only for the Down clues', async () => {
    const strokes = layout.page.cells.map(c =>
      strokeIn(c.rect, {tag: c.expected}),
    );
    const {ctx, live} = onMidi(strokes);
    await switchClues(ctx, 'down');
    expect(await checkPuzzle(ctx)).toMatch(/^Solved!/);
    // The Down list and its tab, and the answer printed in every square.
    const cp = layout.cluePanel!;
    const all = pictures(live.els);
    expect(all).toHaveLength(2 + layout.page.cells.length);
    expect(all).toEqual(expect.arrayContaining([cp.rect, cp.tabs.down.rect]));
    expect(live.els.some(e => strokes.includes(e as any))).toBe(false);
    // Ticks (two lines each) only in the Down list's boxes.
    const downBoxes = puzzle.entries
      .filter(e => e.direction === 'down')
      .map(e => layout.clueBoxes[e.id]);
    const ticks = live.els.filter(
      e =>
        e.type === 700 &&
        downBoxes.some(b =>
          e.geometry!.points!.every(
            (q: any) =>
              q.x >= b.left - 4 &&
              q.x <= b.right + 4 &&
              q.y >= b.top - 4 &&
              q.y <= b.bottom + 4,
          ),
        ),
    );
    expect(ticks.length).toBe(2 * downBoxes.length);
    // A tab switch leaves the printed letters alone.
    expect(await switchClues(ctx, 'across')).toBe('');
    expect(pictures(live.els)).toHaveLength(2 + layout.page.cells.length);
    expect(pictures(live.els)).toEqual(
      expect.arrayContaining([cp.rect, cp.tabs.across.rect]),
    );
  });

  it('does nothing on a Midi page that prints every clue (version 1)', async () => {
    const {ctx, sdk} = setup({
      getCurrentFilePath: async () => ok(NOTE),
      getNotePageTemplate: async () =>
        ok({name: `user_midi-L1c130s2-${ID}-0123456789`, md5: 'x'}),
    });
    expect(await switchClues(ctx, 'down')).toBe('');
    expect(sdk.insertPageElements).not.toHaveBeenCalled();
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
  });
});
