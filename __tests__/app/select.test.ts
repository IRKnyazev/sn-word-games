import {
  checkPuzzle,
  chooseEntry,
  crosswordTapAt,
  switchClues,
  tidyTapMarks,
} from '../../src/app/mini';
import {outlineMarks} from '../../src/games/mini';
import {miniLayout, planMidiPanel} from '../../src/layout/mini';
import {buildGridPuzzle} from '../../src/model/grid';
import {parseMiniFeed} from '../../src/nyt/mini';
import {clearPuzzleCache} from '../../src/puzzles/repository';
import {SAMPLE_MINI} from '../../src/puzzles/sample';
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

// Invented puzzles only: the sample Mini and a made-up Midi.
const DATE = '2026-11-29';
const ID = `nyt-midi-${DATE}`;
const PRIVATE = '/data/user/0/host/files/plugins/x';
const MIDI_NOTE = `/storage/emulated/0/Document/Games/Daily Puzzles/${DATE}/Midi.note`;
const MINI_NOTE =
  '/storage/emulated/0/Note/SupernotePuzzles/Mini - sample-1.note';

const midi = buildGridPuzzle(parseMiniFeed(feedFrom(MIDI_DEF, DATE), 'midi'));
const midiL = miniLayout(midi);
const plan = planMidiPanel(midi);
const MIDI_TEMPLATE = `user_midi-L3c${plan.cell}s${plan.styleIndex}-${ID}-0123456789`;
const miniL = miniLayout(SAMPLE_MINI);

beforeEach(() => clearPuzzleCache());

/** A page that changes when written to. */
function livePage(initial: ElementLike[] = []) {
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
    batchUpdatePageElements: async (nums: number[], created: ElementLike[]) => {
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

function onPage(kind: 'mini' | 'midi', initial: ElementLike[] = []) {
  const live = livePage(initial);
  const fetch: Fetcher = async url => ({
    status: 200,
    contentType: 'application/json',
    url,
    text: async () => JSON.stringify(feedFrom(MIDI_DEF, DATE)),
  });
  const sdk = fakeSdk({
    getPluginDirPath: async () => ok(PRIVATE),
    getCurrentFilePath: async () => ok(kind === 'midi' ? MIDI_NOTE : MINI_NOTE),
    getNotePageTemplate: async () =>
      ok({
        name: kind === 'midi' ? MIDI_TEMPLATE : 'user_mini-sample-1-0123456789',
        md5: 'x',
      }),
    getElements: live.getElements,
    insertPageElements: live.insertPageElements,
    batchUpdatePageElements: live.batchUpdatePageElements,
    createGeometryElement: live.createGeometryElement,
    createPictureElement: live.createPictureElement,
  });
  const ctx = testContext(sdk, {fetch});
  (ctx.files as any).written.set(
    `${PRIVATE}/nyt/midi-${DATE}.json`,
    JSON.stringify(feedFrom(MIDI_DEF, DATE)),
  );
  return {ctx, sdk, live};
}

const centre = (r: {
  left: number;
  top: number;
  right: number;
  bottom: number;
}) => ({
  x: (r.left + r.right) / 2,
  y: (r.top + r.bottom) / 2,
});

/** The outline lines on the page, as point pairs. */
const greyLines = (els: ElementLike[]) =>
  els
    .filter(e => e.type === 700 && e.geometry?.penColor === 0x9d)
    .map(e => JSON.stringify(e.geometry!.points));
const linesOf = (id: string, l = midiL) =>
  outlineMarks(l.entryRects[id]).map(g => JSON.stringify(g.points));

describe('a tap on a number or clue (owner, build 1112)', () => {
  it('finds a number, a clue, or nothing (a dot written in a square)', async () => {
    const {ctx} = onPage('mini');
    const n = await crosswordTapAt(ctx, centre(miniL.numberRects['0-0']));
    expect(n?.hit).toEqual({kind: 'number', number: 1, entries: ['1A', '1D']});
    const c = await crosswordTapAt(ctx, {
      x: miniL.clueRects['7A'].left + 20,
      y: centre(miniL.clueRects['7A']).y,
    });
    expect(c?.hit).toEqual({kind: 'clue', entries: ['7A']});
    expect(
      await crosswordTapAt(ctx, centre(miniL.cellRects[2][2]!)),
    ).toBeNull();
  });

  it('is nothing on a page added to the note', async () => {
    const {ctx, sdk} = onPage('mini');
    (sdk.getNotePageTemplate as jest.Mock).mockImplementation(async () =>
      ok({name: 'style_white', md5: 'x'}),
    );
    expect(
      await crosswordTapAt(ctx, centre(miniL.numberRects['0-0'])),
    ).toBeNull();
  });

  it("a number outlines its entries and returns its clues, which aren't logged", async () => {
    const {ctx, live} = onPage('mini');
    const t = (await crosswordTapAt(ctx, centre(miniL.numberRects['0-0'])))!;
    const text = await chooseEntry(ctx, t);
    const a = SAMPLE_MINI.entries.find(e => e.id === '1A')!;
    expect(text).toContain(`1 Across (${a.cells.length})\n${a.clue}`);
    expect(text).toContain('1 Down');
    expect(greyLines(live.els).sort()).toEqual(
      [...linesOf('1A', miniL), ...linesOf('1D', miniL)].sort(),
    );
    const log = ctx.lines().join('\n');
    expect(log).toMatch(/tap on number 1 \(1A, 1D\)/);
    expect(log).toMatch(/outline: none → 1A, 1D: done/);
    for (const e of SAMPLE_MINI.entries) {
      expect(log).not.toContain(e.clue);
    }
  });

  it('a clue outlines it alone; the same clue again takes the outline off', async () => {
    const {ctx, live} = onPage('mini');
    const at = {
      x: miniL.clueRects['8A'].left + 20,
      y: centre(miniL.clueRects['8A']).y,
    };
    const t = (await crosswordTapAt(ctx, at))!;
    expect(await chooseEntry(ctx, t)).toBe('');
    expect(greyLines(live.els).sort()).toEqual(linesOf('8A', miniL).sort());
    expect(await chooseEntry(ctx, (await crosswordTapAt(ctx, at))!)).toBe('');
    expect(greyLines(live.els)).toEqual([]);
    expect(ctx.lines().join('\n')).toMatch(/outline: 8A → none: done/);
  });

  it("a pen tap's dot goes first in a small write, then the outline in a write that removes no stroke (guide §12)", async () => {
    const {ctx, live, sdk} = onPage('mini');
    const at = centre(miniL.numberRects['0-1']);
    const dot = strokeWithPoints([at, {x: at.x + 3, y: at.y + 2}]);
    live.els.push(dot);
    const t = (await crosswordTapAt(ctx, at))!;
    const batch = sdk.batchUpdatePageElements as jest.Mock;
    const insert = sdk.insertPageElements as jest.Mock;
    batch.mockClear();
    insert.mockClear();
    expect(await chooseEntry(ctx, t, at)).toContain('2 Down');
    expect(live.els.some(e => e.type === 0)).toBe(false);
    const [first] = batch.mock.calls;
    expect(first[0]).toContain(dot.numInPage);
    expect(first[1]).toHaveLength(1);
    // The outline: only lines added, no stroke removed.
    const second = batch.mock.calls[1] ?? insert.mock.calls[0];
    const removed: number[] = batch.mock.calls[1] ? second[0] : [];
    expect(removed).not.toContain(dot.numInPage);
    expect(greyLines(live.els).sort()).toEqual(linesOf('2D', miniL).sort());
  });

  it("leaves the owner's ink near the number alone", async () => {
    const {ctx, live} = onPage('mini');
    const at = centre(miniL.numberRects['0-1']);
    const cell = miniL.cellRects[0][1]!;
    const letter = strokeWithPoints([
      {x: cell.left + 60, y: cell.top + 50},
      {x: cell.left + 140, y: cell.top + 200},
    ]);
    const dot = strokeWithPoints([at, {x: at.x + 2, y: at.y + 2}]);
    live.els.push(letter, dot);
    await chooseEntry(ctx, (await crosswordTapAt(ctx, at))!, at);
    expect(live.els).toContainEqual(letter);
    expect(live.els).not.toContainEqual(dot);
  });

  it('a number tapped again keeps its outline, and only redraws', async () => {
    const {ctx, live, sdk} = onPage('mini');
    const at = centre(miniL.numberRects['0-0']);
    await chooseEntry(ctx, (await crosswordTapAt(ctx, at))!);
    const before = greyLines(live.els).sort();
    const batch = sdk.batchUpdatePageElements as jest.Mock;
    batch.mockClear();
    await chooseEntry(ctx, (await crosswordTapAt(ctx, at))!);
    expect(greyLines(live.els).sort()).toEqual(before);
    expect(batch).not.toHaveBeenCalled();
    expect(ctx.lines().join('\n')).toMatch(
      /outline: 1A, 1D → 1A, 1D: unchanged/,
    );
  });

  it("doesn't write without the page's saved state (it would drop the CHECK marks)", async () => {
    const {ctx, live} = onPage('mini');
    (ctx.store as any).load = async () => {
      throw new Error('gone');
    };
    const t = (await crosswordTapAt(ctx, centre(miniL.numberRects['0-0'])))!;
    expect(await chooseEntry(ctx, t)).toContain('1 Across');
    expect(greyLines(live.els)).toEqual([]);
  });

  it('the outline stays through tidying, and its lines count as ours', async () => {
    const {ctx, live} = onPage('mini');
    const t = (await crosswordTapAt(ctx, centre(miniL.numberRects['0-0'])))!;
    await chooseEntry(ctx, t);
    const lines = greyLines(live.els).sort();
    // A dot on CHECK, tidied: everything else is rewritten as it was.
    const r = miniL.page.zones.find(z => z.id === 'CHECK')!.rect;
    live.els.push(
      strokeWithPoints([
        {x: r.left + 40, y: r.top + 40},
        {x: r.left + 42, y: r.top + 41},
      ]),
    );
    expect(await tidyTapMarks(ctx)).toBe('Tidied the tap marks.');
    expect(greyLines(live.els).sort()).toEqual(lines);
  });
});

describe('CHECK and the outline', () => {
  /** One stroke per square, read as its tag; '' leaves the square empty. */
  const grid = (letters: Record<string, string> = {}) =>
    miniL.page.cells
      .filter(c => letters[c.id] !== '')
      .map(c => strokeIn(c.rect, {tag: letters[c.id] ?? c.expected}));
  const withInk = (letters: Record<string, string>) => {
    const s = onPage('mini', grid(letters));
    (s.sdk.recognize as jest.Mock).mockImplementation(
      async (els: (ElementLike & {tag?: string})[]) =>
        ok(els.map(e => e.tag ?? '?').join('')),
    );
    return s;
  };

  it('keeps the outline while the grid is unsolved', async () => {
    const {ctx, live} = withInk({'4-4': ''});
    await chooseEntry(
      ctx,
      (await crosswordTapAt(ctx, centre(miniL.numberRects['0-0'])))!,
    );
    const lines = greyLines(live.els).sort();
    expect(await checkPuzzle(ctx)).not.toMatch(/^Solved!/);
    expect(greyLines(live.els).sort()).toEqual(expect.arrayContaining(lines));
  });

  it('takes it off when the grid is solved', async () => {
    const {ctx, live} = withInk({});
    await chooseEntry(
      ctx,
      (await crosswordTapAt(ctx, centre(miniL.numberRects['0-0'])))!,
    );
    expect(await checkPuzzle(ctx)).toMatch(/^Solved!/);
    const outline = new Set([...linesOf('1A', miniL), ...linesOf('1D', miniL)]);
    expect(greyLines(live.els).filter(l => outline.has(l))).toEqual([]);
  });
});

describe('on a Midi with one list at a time', () => {
  const acrossClue = midi.entries.find(e => e.direction === 'across')!;

  it('a clue tap outlines the clue of the list on show, and the outline stays when the list changes', async () => {
    const {ctx, live} = onPage('midi');
    expect(await switchClues(ctx, 'across')).toBe('');
    const r = midiL.clueRects[acrossClue.id];
    const at = {x: r.left + 10, y: r.top + 10};
    const t = (await crosswordTapAt(ctx, at))!;
    expect(t.hit.kind).toBe('clue');
    expect(await chooseEntry(ctx, t)).toBe('');
    expect(greyLines(live.els).sort()).toEqual(linesOf(acrossClue.id).sort());
    // The list's pictures are left as they were.
    expect(live.els.filter(e => e.type === 200)).toHaveLength(2);
    expect(await switchClues(ctx, 'down')).toBe('');
    expect(greyLines(live.els).sort()).toEqual(linesOf(acrossClue.id).sort());
    // With Down on show, the same spot is a Down clue (if one is there).
    const t2 = await crosswordTapAt(ctx, at);
    const down = t2?.hit.entries.find(
      id => midi.entries.find(e => e.id === id)?.direction === 'down',
    );
    if (t2 && down) {
      await chooseEntry(ctx, t2);
      expect(greyLines(live.els).sort()).toEqual(linesOf(down).sort());
    }
  });

  it('a number shows its clues from either list', async () => {
    const {ctx} = onPage('midi');
    expect(await switchClues(ctx, 'across')).toBe('');
    const key = Object.keys(midiL.numberRects).find(k =>
      midi.entries.some(
        e =>
          e.direction === 'down' && `${e.cells[0].row}-${e.cells[0].col}` === k,
      ),
    )!;
    const t = (await crosswordTapAt(ctx, centre(midiL.numberRects[key])))!;
    expect(await chooseEntry(ctx, t)).toMatch(/\d+ Down \(\d+\)\n/);
  });
});
