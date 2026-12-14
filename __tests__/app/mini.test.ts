import {
  checkPuzzle,
  currentPuzzlePage,
  gridPromptLines,
  readGrid,
  isPuzzleNotePath,
  marksDiff,
  openReveal,
  puzzleIdFromPath,
  puzzleIdFromTemplate,
  recordReveal,
  revealSquares,
  tidyTapMarks,
} from '../../src/app/mini';
import {NOTHING_CHECKED} from '../../src/app/confirm';
import {inMarkZone} from '../../src/games/mini';
import {
  miniLayout,
  printedLetterRect,
  revealedLetterRect,
} from '../../src/layout/mini';
import {cellKey} from '../../src/model/grid';
import {SAMPLE_MINI} from '../../src/puzzles/sample';
import {describeElement} from '../../src/probes/elements';
import type {ElementLike, GeometrySpec} from '../../src/sdk/types';
import {getRoute, setRoute} from '../../src/ui/route';
import {
  fail,
  fakeSdk,
  geometryEl,
  listAccessor,
  memoryStore,
  ok,
  strokeIn,
  strokeWithPoints,
  testContext,
} from '../helpers/fakes';
import type {Point} from '../../src/layout/geometry';

type Tagged = ElementLike & {tag?: string};

const NOTE = '/storage/emulated/0/Note/SupernotePuzzles/Mini - sample-1.note';
const layout = miniLayout(SAMPLE_MINI);
const onPuzzle = {
  getCurrentFilePath: async () => ok(NOTE),
  getNotePageTemplate: async () =>
    ok({name: 'user_mini-sample-1-0123456789', md5: 'x'}),
};

/** One stroke per square carrying the letter the fake recogniser will read. */
function grid(letters: Record<string, string> = {}): Tagged[] {
  return layout.page.cells
    .filter(c => letters[c.id] !== '')
    .map(c => strokeIn(c.rect, {tag: letters[c.id] ?? c.expected}));
}

/**
 * A grid one square short of solved: CHECK marks it but prints nothing
 * (a solved grid is printed and its ink taken off).
 */
const unsolved = () => grid({'4-4': ''});

const byTags = async (els: Tagged[]) => ok(els.map(e => e.tag ?? '?').join(''));

function setup(
  strokes: Tagged[],
  extra: Record<string, (...a: any[]) => unknown> = {},
) {
  const sdk = fakeSdk({
    ...onPuzzle,
    getElements: async () => ok(strokes),
    recognize: byTags,
    ...extra,
  });
  const ctx = testContext(sdk);
  return {sdk, ctx, store: ctx.store as ReturnType<typeof memoryStore>};
}

describe('puzzle note paths', () => {
  it('recognises puzzle notes, old and new', () => {
    expect(puzzleIdFromPath(NOTE)).toBe('sample-1');
    expect(
      puzzleIdFromPath(
        '/storage/emulated/0/Document/Games/2026-12-08/Mini.note',
      ),
    ).toBe('nyt-2026-12-08');
    expect(
      puzzleIdFromPath(
        '/storage/emulated/0/Document/Games/2026-12-08/Midi.note',
      ),
    ).toBe('nyt-midi-2026-12-08');
    expect(
      puzzleIdFromPath(
        '/storage/emulated/0/Document/Games/Daily Puzzles/2026-12-09/Midi.note',
      ),
    ).toBe('nyt-midi-2026-12-09');
    expect(
      isPuzzleNotePath(
        '/storage/emulated/0/Document/Games/2026-12-08/Wordle.note',
      ),
    ).toBe(false);
    expect(isPuzzleNotePath(NOTE)).toBe(true);
    expect(isPuzzleNotePath('/storage/emulated/0/Note/Diary.note')).toBe(false);
    expect(
      isPuzzleNotePath(
        '/storage/emulated/0/Note/SupernotePuzzles/Probe x.note',
      ),
    ).toBe(false);
    expect(puzzleIdFromTemplate('user_mini-sample-1-0123456789')).toBe(
      'sample-1',
    );
    expect(puzzleIdFromTemplate('user_p1-letters-8733f9fd31')).toBeNull();
    expect(puzzleIdFromTemplate(undefined)).toBeNull();
  });
});

describe('currentPuzzlePage', () => {
  it('finds the puzzle by template name, or by file name if the template is unreadable', async () => {
    const byTemplate = await currentPuzzlePage(testContext(fakeSdk(onPuzzle)));
    expect(typeof byTemplate === 'object' && byTemplate.puzzle.id).toBe(
      'sample-1',
    );
    const byPath = await currentPuzzlePage(
      testContext(
        fakeSdk({
          getCurrentFilePath: async () => ok(NOTE),
          getNotePageTemplate: async () => fail(118, 'not open'),
        }),
      ),
    );
    expect(typeof byPath === 'object' && byPath.puzzle.id).toBe('sample-1');
  });

  it('a page added to the puzzle note (another template) is not the puzzle', async () => {
    const added = await currentPuzzlePage(
      testContext(
        fakeSdk({
          getCurrentFilePath: async () => ok(NOTE),
          getNotePageTemplate: async () => ok({name: 'user_lined', md5: 'x'}),
        }),
      ),
    );
    expect(added).toBe('This page is not a puzzle.');
  });

  it('says when the page is not a puzzle', async () => {
    expect(await currentPuzzlePage(testContext())).toMatch(/not a puzzle/);
  });
});

/**
 * A page that keeps what is written to it, as the note does: the owner's
 * strokes and our marks (`page`), pictures with the rect they were given.
 */
function livePage(strokes: Tagged[], extra: Record<string, any> = {}) {
  const page: ElementLike[] = [...strokes];
  let next = 1_000_000;
  const sdk = fakeSdk({
    ...onPuzzle,
    getElements: async () => ok([...page]),
    recognize: byTags,
    createGeometryElement: async (spec: GeometrySpec) =>
      ok({
        uuid: `geo${next}`,
        type: 700,
        thickness: spec.penWidth,
        geometry: {...spec},
      }),
    createPictureElement: async (path: string, rect: unknown) =>
      ok({uuid: `pic${next}`, type: 200, picture: {picturePath: path, rect}}),
    insertPageElements: async (els: ElementLike[]) => {
      for (const e of els) {
        page.push({...e, layerNum: 0, numInPage: next++});
      }
      return ok(true);
    },
    batchUpdatePageElements: async (nums: number[], els: ElementLike[]) => {
      const gone = new Set(nums);
      page.splice(
        0,
        page.length,
        ...page.filter(e => !gone.has(e.numInPage as number)),
      );
      for (const e of els) {
        page.push({...e, layerNum: 0, numInPage: next++});
      }
      return ok(true);
    },
    ...extra,
  });
  const ctx = testContext(sdk);
  return {
    sdk,
    ctx,
    page,
    store: ctx.store as ReturnType<typeof memoryStore>,
  };
}

/** Our printed letters on a page: picture rects. */
const letterPics = (page: readonly ElementLike[]) =>
  page.filter(e => e.type === 200).map(e => e.picture!.rect as any);

describe('checkPuzzle', () => {
  it('solves a correctly filled grid reading only the Across entries', async () => {
    const strokes = grid();
    const {sdk, ctx, store, page} = livePage(strokes);
    const msg = await checkPuzzle(ctx);
    expect(msg).toMatch(/^Solved!/);
    // Every square has its answer read Across, so no Down entry can change
    // a verdict: one call per Across entry, and no stroke copies moved.
    const across = SAMPLE_MINI.entries.filter(e => e.direction === 'across');
    expect(sdk.recognize).toHaveBeenCalledTimes(across.length);
    expect(sdk.createStrokeElement).not.toHaveBeenCalled();
    expect(ctx.lines().join('\n')).toMatch(
      /Down entries Across already decides: not read \{"count":5\}/,
    );
    // Solved: one write takes the ink off and adds a letter per square, the
    // anchor and a tick (2 lines) per entry; a hairline write redraws.
    const white = layout.page.cells.length;
    const [[removed, added], [redraw]] = sdk.batchUpdatePageElements.mock.calls;
    expect(removed).toHaveLength(white);
    expect(added).toHaveLength(white + 1 + 2 * SAMPLE_MINI.entries.length);
    // The hairline rewritten alone: the page is redrawn.
    expect(redraw).toHaveLength(1);
    expect(sdk.createPictureElement).toHaveBeenCalledTimes(white);
    expect(msg).toMatch(/Your answers are now printed in the grid\.$/);
    // The ink is gone; a letter sits in every square, clear of its number.
    expect(page.some(e => strokes.includes(e as Tagged))).toBe(false);
    expect(letterPics(page)).toHaveLength(white);
    for (const c of layout.page.cells) {
      expect(letterPics(page)).toContainEqual(printedLetterRect(c.rect));
    }
    expect(sdk.saveCurrentNote).not.toHaveBeenCalled();
    const s = store.states.get(NOTE)!;
    expect(s.checks).toBe(1);
    expect(s.solvedAt).not.toBeNull();
    expect(s.lastCheck?.solved).toBe(true);
  });

  it('reads a Down entry only where Across leaves a square undecided', async () => {
    const {sdk, ctx} = setup(grid({'1-1': 'X'}));
    await checkPuzzle(ctx);
    const read = sdk.recognize.mock.calls.map(([els]) =>
      (els as Tagged[]).map(e => e.tag).join(''),
    );
    // The five Across entries, then only 2D (through the wrong square).
    expect(read).toEqual(['SPAS', 'TXLES', 'ALIVE', 'TOKEN', 'TENT', 'PXLOT']);
    expect(ctx.lines().join('\n')).toMatch(
      /Down entries Across already decides: not read \{"count":4\}/,
    );
  });

  it('marks a wrong square and both its entries', async () => {
    const {sdk, ctx} = setup(grid({'1-1': 'X'}));
    const msg = await checkPuzzle(ctx);
    expect(msg).toMatch(/8 of 10 entries right/);
    expect(msg).toMatch(/5A read TXLES/);
    expect(msg).toMatch(/2D read PXLOT/);
    const specs = sdk.createGeometryElement.mock.calls.map(([spec]) => spec);
    const zone = layout.wrongZones['1-1'];
    expect(
      specs.some(sp =>
        sp.points.every(
          (p: {x: number; y: number}) =>
            p.x >= zone.left &&
            p.x <= zone.right &&
            p.y >= zone.top &&
            p.y <= zone.bottom,
        ),
      ),
    ).toBe(true);
  });

  it('forgives non-letter look-alikes of the right letter', async () => {
    // Measured misreads: O as "0", S as "5", V as "✓"; lower case is fine.
    const {ctx} = setup(grid({'3-1': '0', '0-3': '5', '2-3': '✓', '2-1': 'l'}));
    expect(await checkPuzzle(ctx)).toMatch(/^Solved!/);
  });

  it('never forgives a different letter (I written where L belongs)', async () => {
    const {ctx} = setup(grid({'1-2': 'I'}));
    const msg = await checkPuzzle(ctx);
    expect(msg).toMatch(/5A read TIIES/);
    expect(msg).toMatch(/3D read AIIKE/);
  });

  it('logs no answers: right squares by status only', async () => {
    const {ctx} = setup(grid({'1-1': 'X'}));
    await checkPuzzle(ctx);
    const log = ctx.lines().join('\n');
    expect(log).toMatch(/square 1-1: wrong \(read X\)/);
    expect(log).toMatch(/square 0-0: right(?! \()/);
    expect(log).not.toMatch(/TOKEN|ALIVE|SPAS|TENT|STAT|SEVEN|SENT/);
  });

  it('reads square by square when an entry comes back with the wrong letter count', async () => {
    const strokes = grid();
    const {sdk, ctx} = setup(strokes, {
      // Entries that include square 0-0 come back with an extra letter.
      recognize: async (els: Tagged[]) =>
        ok(
          els.length > 1 && els[0].tag === 'S' && els.includes(strokes[0])
            ? `${els.map(e => e.tag).join('')}Q`
            : els.map(e => e.tag).join(''),
        ),
    });
    const msg = await checkPuzzle(ctx);
    expect(msg).toMatch(/^Solved!/);
    // 5 Across + 4 Down calls (6D has no square in row 0, whose Across
    // reading broke) + one single read: only square 0-0 (in both broken
    // entries) has no word reading; the others are read by their crossing words.
    expect(sdk.recognize.mock.calls.length).toBe(5 + 4 + 1);
  });

  it('M1 device case: a weak single reading never overrides the word (I as T, K as V)', async () => {
    // 3D came back "A L I K -" (E as "-"); squares read alone gave T and V.
    const strokes = grid({'4-4': 'I', '1-4': 'S'});
    const {ctx} = setup(strokes, {
      recognize: async (els: Tagged[]) => {
        const text = els.map(e => e.tag).join('');
        if (els.length === 1) {
          return ok({I: 'T', K: 'V'}[text] ?? text);
        }
        return ok(text === 'ALIKE' ? 'A\nL\nI\nK\n-' : text);
      },
    });
    const msg = await checkPuzzle(ctx);
    // Only the deliberate mistake (TENI / SENI) is wrong.
    expect(msg).toMatch(/8 of 10 entries right/);
    expect(msg).toMatch(/9A read TENI/);
    expect(msg).toMatch(/6D read SENI/);
    expect(msg).not.toMatch(/7A|8A|3D/);
  });

  describe('M1.1 device case (CHECK at 20:51): A as "+"/"t", serif I, V as "r"', () => {
    // What the device read for each entry; 2D and 3D didn't map (4 letters
    // for 5 squares) and their text wasn't logged.
    const device: Record<string, string> = {
      ALIVE: '+ LIVE',
      STAT: 'S\nT\nt\nT',
      SEVEN: 'S\nE\nr\nE\nN',
      PILOT: 'PLOT',
      ALIKE: 'ALKE',
    };
    const replay = (singleA: string) =>
      setup(grid(), {
        recognize: async (els: Tagged[]) => {
          const text = els.map(e => e.tag).join('');
          if (els.length === 1) {
            return ok(text === 'A' ? singleA : text);
          }
          return ok(device[text] ?? text);
        },
      });

    it('is solved when the A, read alone, is an A', async () => {
      const {ctx} = replay('A');
      expect(await checkPuzzle(ctx)).toMatch(/^Solved!/);
    });

    it("only the A is wrong when it can't be read alone either", async () => {
      const {ctx} = replay('');
      const msg = await checkPuzzle(ctx);
      expect(msg).toMatch(/8 of 10 entries right/);
      expect(msg).toMatch(/7A read TLIVE · 1D read STTT/);
      expect(msg).not.toMatch(/4D|3D|Couldn't read/);
    });

    it('logs wrong entries as shapes: no letters of right squares', async () => {
      const {ctx} = replay('');
      await checkPuzzle(ctx);
      const log = ctx.lines().join('\n');
      expect(log).toMatch(/7A reading shape "\+ AAAA"/);
      expect(log).toMatch(/1D reading shape "A\\nA\\na\\nA"/);
      expect(log).not.toMatch(/LIVE|raw reading/);
      // The wrong square's own reading is still there.
      expect(log).toMatch(/square 2-0: wrong \(read T\)/);
    });

    it('logs the shape of unmapped readings, never their letters', async () => {
      // Row 2 read a letter short, so the Down entries through it are read.
      const {ctx} = setup(grid(), {
        recognize: async (els: Tagged[]) => {
          const text = els.map(e => e.tag).join('');
          if (els.length === 1) {
            return ok(text);
          }
          return ok(text === 'ALIVE' ? 'ALIV' : device[text] ?? text);
        },
      });
      await checkPuzzle(ctx);
      const lines = ctx.lines();
      const shapes = lines.filter(l => l.includes('not mapped'));
      expect(shapes.join('\n')).toMatch(/"shape":"AAAA"/);
      expect(shapes.join('\n')).toMatch(/2D as a column: not mapped/);
      expect(lines.join('\n')).not.toMatch(/PLOT|ALKE|ALIV/);
    });
  });

  it('reports empty and unreadable squares without calling them wrong', async () => {
    const {ctx} = setup(grid({'0-0': '', '4-4': '?'}), {
      recognize: async (els: Tagged[]) =>
        ok(els.map(e => (e.tag === '?' ? '' : e.tag)).join('')),
    });
    const msg = await checkPuzzle(ctx);
    expect(msg).toMatch(/1 empty square\./);
    expect(msg).toMatch(/Couldn't read: row 5 col 5/);
    expect(msg).not.toMatch(/Wrong:/);
  });

  it('replaces only our marks: never strokes, never geometry outside mark zones', async () => {
    const box = layout.clueBoxes['5A'];
    const oldMark: ElementLike = {
      ...geometryEl(
        [
          {x: box.left + 10, y: box.top + 10},
          {x: box.right - 10, y: box.bottom - 10},
        ],
        70,
      ),
      geometry: {
        type: 'straightLine',
        penType: 10,
        penColor: 0,
        points: [
          {x: box.left + 10, y: box.top + 10},
          {x: box.right - 10, y: box.bottom - 10},
        ],
      },
    };
    // A shape the owner drew in a clue box with their own pen settings.
    const ownersShapeInBox: ElementLike = {
      ...geometryEl([{x: box.left + 5, y: box.top + 5}], 72),
      geometry: {
        type: 'GEO_polygon',
        penType: 16,
        penColor: 0,
        points: [
          {x: box.left + 5, y: box.top + 5},
          {x: box.right - 5, y: box.bottom - 5},
        ],
      },
    };
    const square = layout.cellRects[2][2]!;
    const usersShape = geometryEl(
      [
        {x: square.left + 60, y: square.top + 60},
        {x: square.right - 60, y: square.bottom - 60},
      ],
      71,
    );
    const strokes = [...unsolved(), oldMark, usersShape, ownersShapeInBox];
    const {sdk, ctx} = setup(strokes);
    await checkPuzzle(ctx);
    const [nums] = sdk.batchUpdatePageElements.mock.calls[0];
    expect(nums).toEqual([70]);
  });

  it('tidies pen-tap dots on the printed buttons, and nothing else', async () => {
    const check = layout.page.zones.find(z => z.id === 'CHECK')!.rect;
    const square = layout.cellRects[1][1]!;
    const dotOnButton = strokeWithPoints(
      [
        {x: check.left + 100, y: check.top + 60},
        {x: check.left + 103, y: check.top + 62},
      ],
      {numInPage: 80},
    );
    const dotInSquare = strokeWithPoints(
      [
        {x: square.left + 100, y: square.top + 100},
        {x: square.left + 102, y: square.top + 101},
      ],
      {numInPage: 81},
    );
    const lineOverButton = strokeWithPoints(
      [
        {x: check.left + 10, y: check.top + 60},
        {x: check.right - 10, y: check.top + 60},
      ],
      {numInPage: 82},
    );
    const {sdk, ctx} = setup([
      ...unsolved(),
      dotOnButton,
      dotInSquare,
      lineOverButton,
    ]);
    await checkPuzzle(ctx);
    const [nums] = sdk.batchUpdatePageElements.mock.calls[0];
    expect(nums).toEqual([80]);
  });

  it('M1.1 device: tidies tap marks up to tap size on REVEAL, keeps bigger strokes', async () => {
    const reveal = layout.page.zones.find(z => z.id === 'REVEAL')!.rect;
    // A pen tap that slid ~40 px (left on REVEAL by taps that moved 8-12 px).
    const flick = strokeWithPoints(
      Array.from({length: 30}, (_, i) => ({
        x: reveal.left + 100 + i,
        y: reveal.top + 40 + i * 1.2,
      })),
      {numInPage: 84},
    );
    const scribble = strokeWithPoints(
      [
        {x: reveal.left + 20, y: reveal.top + 20},
        {x: reveal.left + 100, y: reveal.top + 90},
      ],
      {numInPage: 85},
    );
    const {sdk, ctx} = setup([...unsolved(), flick, scribble]);
    await checkPuzzle(ctx);
    const [nums] = sdk.batchUpdatePageElements.mock.calls[0];
    expect(nums).toEqual([84]);
    expect(ctx.lines().join('\n')).toMatch(
      /left 1 larger strokes on the buttons.*80×70 px\/2 pts/,
    );
  });

  describe('tap-dot tidying edge cases', () => {
    const check = layout.page.zones.find(z => z.id === 'CHECK')!.rect;
    const dotAt = (x: number, y: number, extra = {}) =>
      strokeWithPoints(
        [
          {x, y},
          {x: x + 3, y: y + 2},
        ],
        extra,
      );

    it('keeps dots on another layer, unnumbered strokes, and dense or straddling strokes', async () => {
      const dense = strokeWithPoints(
        Array.from({length: 401}, (_, i) => ({
          x: check.left + 50 + (i % 3),
          y: check.top + 50,
        })),
        {numInPage: 90},
      );
      const straddling = dotAt(check.left - 10, check.top + 40, {
        numInPage: 91,
      });
      const otherLayer = dotAt(check.left + 60, check.top + 60, {
        numInPage: 92,
        layerNum: 1,
      });
      const unnumbered = dotAt(check.left + 80, check.top + 60, {numInPage: 0});
      const {sdk, ctx} = setup([
        ...unsolved(),
        dense,
        straddling,
        otherLayer,
        unnumbered,
      ]);
      await checkPuzzle(ctx);
      expect(sdk.insertPageElements).toHaveBeenCalled(); // no old marks, nothing deleted
      expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
    });

    it("a stroke whose points can't be read is never a dot, and CHECK still works", async () => {
      const broken: ElementLike = {
        uuid: 'broken',
        type: 0,
        layerNum: 0,
        numInPage: 93,
        stroke: {
          penType: 10,
          points: {
            size: async () => {
              throw new Error('206 cache full');
            },
            getRange: async () => [],
          },
        },
      };
      const {sdk, ctx} = setup([...unsolved(), broken]);
      expect(await checkPuzzle(ctx)).toMatch(/1 empty square/);
      expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
    });

    const withDotAndOldMark = () => {
      const box = layout.clueBoxes['1A'];
      const oldMark: ElementLike = {
        ...geometryEl([], 70),
        geometry: {
          type: 'straightLine',
          penType: 10,
          penColor: 0,
          points: [
            {x: box.left + 10, y: box.top + 10},
            {x: box.right - 10, y: box.bottom - 10},
          ],
        },
      };
      return [
        ...unsolved(),
        oldMark,
        dotAt(check.left + 100, check.top + 60, {numInPage: 80}),
      ];
    };

    it('element list numbered differently but stable: marks replaced, dots left alone', async () => {
      const {sdk, ctx} = setup(withDotAndOldMark(), {
        getElementNumList: async () => ok([1, 2, 3]),
      });
      await checkPuzzle(ctx);
      const [nums] = sdk.batchUpdatePageElements.mock.calls[0];
      expect(nums).toEqual([70]);
    });

    it('element list unavailable: marks replaced, dots left alone', async () => {
      const {sdk, ctx} = setup(withDotAndOldMark(), {
        getElementNumList: async () => fail(100, 'no such API'),
      });
      await checkPuzzle(ctx);
      const [nums] = sdk.batchUpdatePageElements.mock.calls[0];
      expect(nums).toEqual([70]);
    });

    it('page still changing (owner writing): nothing is deleted or inserted', async () => {
      let n = 0;
      const {sdk, ctx} = setup(withDotAndOldMark(), {
        getElementNumList: async () => ok([1000 + n++]),
      });
      const msg = await checkPuzzle(ctx);
      expect(msg).toMatch(/Couldn't update the marks/);
      expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
      expect(sdk.insertPageElements).not.toHaveBeenCalled();
    });
  });

  it("doesn't touch the page if the note changed while checking", async () => {
    let calls = 0;
    const {sdk, ctx} = setup(unsolved(), {
      getCurrentFilePath: async () =>
        ok(++calls > 1 ? '/storage/emulated/0/Note/Diary.note' : NOTE),
    });
    const msg = await checkPuzzle(ctx);
    expect(msg).toMatch(/Couldn't update the marks/);
    expect(sdk.insertPageElements).not.toHaveBeenCalled();
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
  });

  it('says when it is not on a puzzle page', async () => {
    const sdk = fakeSdk();
    expect(await checkPuzzle(testContext(sdk))).toMatch(/not a puzzle/);
    expect(sdk.getElements).not.toHaveBeenCalled();
  });
});

describe('a solved grid is printed (owner, 2026-12-09)', () => {
  const white = layout.page.cells.length;

  it("isn't read again: a second CHECK asks nothing, writes nothing and says it's solved", async () => {
    const {sdk, ctx, page} = livePage(grid());
    expect(await checkPuzzle(ctx)).toMatch(/printed in the grid/);
    const reads = sdk.recognize.mock.calls.length;
    const asked = sdk.confirm.mock.calls.length;
    const writes = sdk.batchUpdatePageElements.mock.calls.length;
    const msg = await checkPuzzle(ctx);
    expect(msg).toBe('Solved! Every square is right.');
    expect(sdk.recognize.mock.calls.length).toBe(reads);
    expect(sdk.confirm.mock.calls.length).toBe(asked);
    expect(sdk.batchUpdatePageElements.mock.calls.length).toBe(writes);
    expect(letterPics(page)).toHaveLength(white);
    expect(ctx.lines().join('\n')).toMatch(
      /"printed":\{"before":\d+,"now":null\}/,
    );
  });

  it('ignores ink written over a printed letter, even with the saved game gone', async () => {
    const {sdk, ctx, page, store} = livePage(grid());
    await checkPuzzle(ctx);
    store.states.clear();
    page.push(strokeIn(layout.page.cells[0].rect, {tag: 'X'}));
    const reads = sdk.recognize.mock.calls.length;
    const asked = sdk.confirm.mock.calls.length;
    expect(await checkPuzzle(ctx)).toMatch(/^Solved!/);
    expect(sdk.recognize.mock.calls.length).toBe(reads);
    expect(sdk.confirm.mock.calls.length).toBe(asked);
  });

  it('leaves ink outside the grid', async () => {
    const box = layout.clueBoxes['1A'];
    const margin = strokeWithPoints([
      {x: 40, y: 700},
      {x: 60, y: 900},
    ]);
    const onClue = strokeWithPoints([
      {x: box.right + 20, y: box.top + 10},
      {x: box.right + 300, y: box.top + 12},
    ]);
    const strokes = grid();
    const {ctx, page} = livePage([...strokes, margin, onClue]);
    expect(await checkPuzzle(ctx)).toMatch(/printed in the grid/);
    expect(page).toContain(margin);
    expect(page).toContain(onClue);
    expect(page.some(e => strokes.includes(e as Tagged))).toBe(false);
  });

  it("keeps the ink when the letters can't be printed", async () => {
    let calls = 0;
    const strokes = grid();
    const {ctx, page} = livePage(strokes, {
      getCurrentFilePath: async () =>
        ok(++calls > 1 ? '/storage/emulated/0/Note/Diary.note' : NOTE),
    });
    const msg = await checkPuzzle(ctx);
    expect(msg).toMatch(/^Solved!/);
    expect(msg).toMatch(
      /Couldn't print the answers in the grid; your ink is still there/,
    );
    expect(strokes.every(st => page.includes(st))).toBe(true);
    expect(letterPics(page)).toHaveLength(0);
  });

  it('prints nothing when a letter picture fails, and keeps the ink', async () => {
    let n = 0;
    const strokes = grid();
    const {ctx, page} = livePage(strokes, {
      createPictureElement: async (path: string, rect: unknown) =>
        ++n === 5
          ? fail(102, `couldn't open ${path}`)
          : ok({uuid: 'p', type: 200, picture: {picturePath: path, rect}}),
    });
    const msg = await checkPuzzle(ctx);
    expect(msg).toMatch(/Couldn't print the answers/);
    expect(strokes.every(st => page.includes(st))).toBe(true);
    // The marks still go on: the anchor and a tick per entry.
    expect(page.filter(e => e.type === 700)).toHaveLength(
      1 + 2 * SAMPLE_MINI.entries.length,
    );
    expect(letterPics(page)).toHaveLength(0);
    // The code only: the message names the file.
    expect(ctx.lines().join('\n')).toMatch(/letter picture failed \(102\)/);
    expect(ctx.lines().join('\n')).not.toMatch(/xletter-/);
  });

  it('prints again over a print that only partly landed, without doubling letters', async () => {
    const strokes = grid();
    const {ctx, page} = livePage(strokes);
    // Two squares printed (a print that didn't all land), their ink gone.
    const done = layout.page.cells.slice(0, 2);
    for (const c of done) {
      const i = page.findIndex(
        e => strokes.includes(e as Tagged) && (e as Tagged).tag === c.expected,
      );
      page.splice(i, 1);
      page.push({
        uuid: `old-${c.id}`,
        type: 200,
        layerNum: 0,
        numInPage: 900 + page.length,
        picture: {picturePath: '/x.png', rect: printedLetterRect(c.rect)},
      });
    }
    const msg = await checkPuzzle(ctx);
    expect(msg).toMatch(/^Solved!/);
    expect(msg).toMatch(/printed in the grid/);
    expect(letterPics(page)).toHaveLength(white);
    expect(ctx.lines().join('\n')).toMatch(/"printed":2/);
  });

  it("names the letters' pictures by content only", async () => {
    const {ctx, sdk} = livePage(grid());
    await checkPuzzle(ctx);
    const paths = sdk.createPictureElement.mock.calls.map(([p]) => p as string);
    expect(paths.every(p => /\/xletter-[0-9a-f]{10}\.png$/.test(p))).toBe(true);
    // One picture per letter of the alphabet used, drawn once each.
    const letters = new Set(layout.page.cells.map(c => c.expected));
    expect(new Set(paths).size).toBe(letters.size);
    expect(ctx.lines().join('\n')).not.toMatch(/TOKEN|ALIVE|SPAS|TENT/);
  });
});

describe('marks already on the page', () => {
  const line = (
    x: number,
    num?: number,
    more: Partial<GeometrySpec> = {},
  ): ElementLike => ({
    uuid: `l${x}-${num ?? 'new'}`,
    type: 700,
    layerNum: 0,
    numInPage: num,
    thickness: more.penWidth ?? 100,
    geometry: {
      type: 'straightLine',
      // 10 px apart: well beyond MARK_NEAR_PX.
      points: [
        {x: 10 * x, y: 10},
        {x: 10 * x + 5, y: 20},
      ],
      penColor: 0x00,
      penType: 10,
      penWidth: 100,
      ...more,
    },
  });
  const infos = (els: ElementLike[]) =>
    Promise.all(els.map((e, i) => describeElement(e, i)));

  it('keeps the same marks, removes the rest and adds the new', async () => {
    const page = [line(1, 11), line(2, 12), line(3, 13)];
    const created = [line(1), line(3), line(4)];
    const d = marksDiff(await infos(page), [11, 12, 13, 99], created);
    expect(d.remove).toEqual([12, 99]);
    expect(d.add).toEqual([created[2]]);
    expect(d.kept).toBe(2);
  });

  it('writes nothing when every mark is already there', async () => {
    const page = [line(1, 11), line(2, 12)];
    const d = marksDiff(await infos(page), [11, 12], [line(2), line(1)]);
    expect(d).toEqual({remove: [], add: [], kept: 2, near: 0, missBy: []});
  });

  it('rewrites one kept mark when only removals are left, the white hairline first', async () => {
    const white = {penColor: 0xfe};
    const page = [line(1, 11), line(2, 12, white)];
    const created = [line(1), line(2, undefined, white)];
    const d = marksDiff(await infos(page), [11, 12, 50], created);
    expect(d.remove).toEqual([50, 12]);
    expect(d.add).toEqual([created[1]]);
    expect(d.kept).toBe(1);
  });

  it('matches each mark once, and not across colours, widths or pictures', async () => {
    const page = [
      line(1, 11),
      line(2, 12, {penColor: 0x9d}),
      line(3, 13, {penWidth: 400}),
      {
        uuid: 'pic',
        type: 200,
        layerNum: 0,
        numInPage: 14,
        picture: {
          picturePath: '/note/cache/1.png',
          rect: {left: 0, top: 0, right: 9, bottom: 9},
        },
      },
    ];
    const created: ElementLike[] = [
      line(1),
      line(1),
      line(2),
      line(3),
      {
        uuid: 'newpic',
        type: 200,
        picture: {
          picturePath: '/ours/1.png',
          rect: {left: 0, top: 0, right: 9, bottom: 9},
        },
      },
    ];
    const d = marksDiff(await infos(page), [11, 12, 13, 14], created);
    expect(d.kept).toBe(1);
    expect(d.remove).toEqual([12, 13, 14]);
    expect(d.add).toEqual(created.slice(1));
  });

  it('a width the page leaves out still matches', async () => {
    const onPage = line(1, 11);
    delete onPage.thickness;
    delete onPage.geometry!.penWidth;
    const d = marksDiff(await infos([onPage]), [11], [line(1)]);
    expect(d).toEqual({remove: [], add: [], kept: 1, near: 0, missBy: []});
  });

  it('keeps a mark the page reports a pixel or two off, or reversed (build 1105: 3 of 40 kept)', async () => {
    const moved = (el: ElementLike, pts: {x: number; y: number}[]) => ({
      ...el,
      geometry: {...el.geometry!, points: pts},
    });
    const page = [
      moved(line(1, 11), [
        {x: 11, y: 9},
        {x: 17, y: 21},
      ]),
      moved(line(2, 12), [
        {x: 25, y: 20},
        {x: 20, y: 10},
      ]),
      moved(line(3, 13), [
        {x: 33, y: 10},
        {x: 35, y: 20},
      ]),
    ];
    const d = marksDiff(
      await infos(page),
      [11, 12, 13],
      [line(1), line(2), line(3)],
    );
    expect(d.kept).toBe(2);
    expect(d.near).toBe(1);
    // Line 3's first point is 3 px off: it's rewritten.
    expect(d.remove).toEqual([13]);
    expect(d.missBy).toEqual([3]);
  });

  it('a second CHECK of the same grid writes nothing; a change writes only its marks', async () => {
    const strokes = unsolved();
    const {sdk, ctx, page} = livePage(strokes);
    expect(await checkPuzzle(ctx)).toMatch(/1 empty square/);
    const first = page.length - strokes.length;
    expect(sdk.insertPageElements).toHaveBeenCalledTimes(1);

    const calls = (sdk.recognize as jest.Mock).mock.calls.length;
    expect(await checkPuzzle(ctx)).toMatch(/1 empty square/);
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
    expect(ctx.lines().join('\n')).toContain(
      `marks: unchanged (${first} kept)`,
    );
    // Nothing changed: nothing is read again.
    expect((sdk.recognize as jest.Mock).mock.calls.length).toBe(calls);
    expect(ctx.lines().join('\n')).toMatch(
      /readings reused: ink unchanged since a CHECK.*"count":\d+/,
    );

    // One square rewritten: a cross and two fewer ticks, the rest kept.
    const wrong = strokes.find(e => e.tag === 'I' && e.stroke)!;
    const acc = wrong.stroke!.points!;
    const pts = await acc.getRange(0, await acc.size());
    wrong.tag = 'X';
    wrong.stroke = strokeWithPoints(
      pts.map(p => ({x: p.x + 3, y: p.y + 2})),
    ).stroke;
    const msg = await checkPuzzle(ctx);
    expect(msg).toMatch(/entries right/);
    expect(msg).toMatch(/5A read TXLES/);
    const [[removed, added]] = (sdk.batchUpdatePageElements as jest.Mock).mock
      .calls;
    expect(removed.length).toBeLessThan(first / 2);
    expect(added.length).toBeLessThan(first / 2);
    // The page ends up with exactly what a fresh write would put there.
    const fresh = livePage(strokes);
    await checkPuzzle(fresh.ctx);
    const keys = async (els: ElementLike[]) =>
      (await infos(els)).map(i => i.markKey).sort();
    expect(await keys(page)).toEqual(await keys(fresh.page));
  });
});

describe('reveal', () => {
  it('records reveals and draws grey triangles', async () => {
    const {sdk, ctx, store} = setup([]);
    await recordReveal(ctx, 'sample-1', NOTE, ['0-0', '0-1']);
    await recordReveal(ctx, 'sample-1', NOTE, ['0-1']);
    expect(store.states.get(NOTE)!.revealed).toEqual(['0-0', '0-1']);
    await revealSquares(ctx, []);
    const specs = sdk.createGeometryElement.mock.calls.map(([spec]) => spec);
    // anchor + 3 lines per revealed square
    expect(specs).toHaveLength(1 + 3 * 2);
    expect(specs.slice(1).every(s => s.penColor === 0x9d)).toBe(true);
    const marks = specs.slice(1).map(s => ({
      left: Math.min(...s.points.map((p: any) => p.x)),
      top: Math.min(...s.points.map((p: any) => p.y)),
      right: Math.max(...s.points.map((p: any) => p.x)),
      bottom: Math.max(...s.points.map((p: any) => p.y)),
    }));
    expect(marks.every(m => inMarkZone(layout, m))).toBe(true);
  });

  const cellOf = (id: string) => layout.page.cells.find(c => c.id === id)!;
  /** The owner's strokes that start in square `id`. */
  const inkIn = async (page: readonly ElementLike[], id: string) => {
    const r = cellOf(id).rect;
    let n = 0;
    for (const e of page.filter(x => x.type === 0)) {
      const [p] = await e.stroke!.points!.getRange(0, 1);
      n +=
        p.x >= r.left && p.x < r.right && p.y >= r.top && p.y < r.bottom
          ? 1
          : 0;
    }
    return n;
  };
  /** A letter picture already on the page, as the note reports it. */
  const picture = (rect: unknown, num: number): ElementLike => ({
    uuid: `old${num}`,
    type: 200,
    layerNum: 0,
    numInPage: num,
    picture: {picturePath: '/note/cache/x.png', rect: rect as any},
  });

  it('prints revealed squares in grey and takes the ink in them off (owner, 2026-12-09)', async () => {
    // Only row 0's squares have ink: one stroke each, its tag its letter.
    const strokes = layout.page.cells
      .filter(c => c.id.startsWith('0-'))
      .map(c => strokeIn(c.rect, {tag: c.expected}));
    const {sdk, ctx, page, store} = livePage(strokes);
    await recordReveal(ctx, 'sample-1', NOTE, ['0-0', '0-1']);
    expect(await revealSquares(ctx, [], NOTE)).toBe(
      'Revealed squares are printed in grey.',
    );
    expect(letterPics(page)).toEqual([
      revealedLetterRect(cellOf('0-0').rect),
      revealedLetterRect(cellOf('0-1').rect),
    ]);
    // The ink in those two squares is gone; the rest of the row stays.
    expect(await inkIn(page, '0-0')).toBe(0);
    expect(await inkIn(page, '0-1')).toBe(0);
    expect(await inkIn(page, '0-2')).toBe(1);
    expect(await inkIn(page, '0-3')).toBe(1);
    // The grey triangles stay: anchor + 3 lines per revealed square.
    const geo = page.filter(e => e.type === 700);
    expect(geo).toHaveLength(1 + 3 * 2);
    // Strokes went, so only their patch was redrawn: a write of the
    // hairline alone redraws the page.
    const writes = sdk.batchUpdatePageElements.mock.calls;
    expect(writes).toHaveLength(2);
    expect(writes[0][0]).toHaveLength(2);
    expect(writes[1][0]).toHaveLength(1);
    expect(writes[1][1]).toHaveLength(1);
    expect(store.states.get(NOTE)!.revealed).toEqual(['0-0', '0-1']);
    // Pictures named by content only; the log has counts, never letters.
    const paths = sdk.createPictureElement.mock.calls.map(([p]) => p as string);
    expect(paths.every(p => /\/xletter-[0-9a-f]{10}\.png$/.test(p))).toBe(true);
    const log = ctx.lines().join('\n');
    expect(log).toMatch(/"printed":2,"strokesRemoved":2/);
    expect(log).not.toMatch(/xletter-|SPAS|"S"|"P"/);
  });

  it('a later reveal prints only its own square; letters already there stay', async () => {
    const strokes = grid();
    const {sdk, ctx, page} = livePage(strokes);
    await recordReveal(ctx, 'sample-1', NOTE, ['0-0']);
    await revealSquares(ctx, [], NOTE);
    const first = page.find(e => e.type === 200)!;
    await recordReveal(ctx, 'sample-1', NOTE, ['2-2']);
    await revealSquares(ctx, [], NOTE);
    expect(sdk.createPictureElement).toHaveBeenCalledTimes(2);
    expect(page).toContain(first);
    expect(letterPics(page)).toEqual([
      revealedLetterRect(cellOf('0-0').rect),
      revealedLetterRect(cellOf('2-2').rect),
    ]);
    expect(await inkIn(page, '2-2')).toBe(0);
    expect(await inkIn(page, '2-1')).toBe(1);
  });

  it('a square revealed only by its triangle (state lost) is printed too', async () => {
    const {ctx, page} = livePage(grid());
    await recordReveal(ctx, 'sample-1', NOTE, ['1-1']);
    await revealSquares(ctx, [], NOTE);
    // The saved state is gone (an update empties the plugin's folder) and
    // the grey letter erased: the triangle still says the square was revealed.
    (ctx.store as ReturnType<typeof memoryStore>).states.clear();
    page.splice(
      page.findIndex(e => e.type === 200),
      1,
    );
    await revealSquares(ctx, [], NOTE);
    expect(letterPics(page)).toEqual([revealedLetterRect(cellOf('1-1').rect)]);
  });

  it('a square printed black (a solved grid) is left as it is', async () => {
    const strokes = unsolved();
    const black = picture(printedLetterRect(cellOf('0-0').rect), 500);
    const {sdk, ctx, page} = livePage([...strokes, black]);
    await recordReveal(ctx, 'sample-1', NOTE, ['0-0']);
    expect(await revealSquares(ctx, [], NOTE)).toBe(
      'Revealed squares are marked with a grey triangle.',
    );
    expect(sdk.createPictureElement).not.toHaveBeenCalled();
    expect(page).toContain(black);
    expect(strokes.every(st => page.includes(st))).toBe(true);
  });

  it('an empty square is printed without a second write', async () => {
    const {sdk, ctx, page} = livePage(grid({'4-4': ''}));
    await recordReveal(ctx, 'sample-1', NOTE, ['4-4']);
    await revealSquares(ctx, [], NOTE);
    expect(letterPics(page)).toEqual([revealedLetterRect(cellOf('4-4').rect)]);
    // Nothing was taken off: the write itself redraws the page.
    expect(sdk.insertPageElements).toHaveBeenCalledTimes(1);
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
  });

  it("CHECK takes a grey letter as its square's answer, and the solved grid keeps it grey", async () => {
    // 0-0 was revealed (its grey letter on the page, the saved state
    // gone) and then written over wrongly: the ink there isn't read.
    const strokes = grid({'0-0': 'Z'});
    const grey = picture(revealedLetterRect(cellOf('0-0').rect), 600);
    const {sdk, ctx, page} = livePage([...strokes, grey]);
    const msg = await checkPuzzle(ctx);
    expect(msg).toMatch(/^Solved! Every square is right \(1 revealed\)\./);
    expect(msg).toMatch(/printed in the grid/);
    const white = layout.page.cells.length;
    expect(letterPics(page)).toHaveLength(white);
    expect(letterPics(page)).toContainEqual(
      revealedLetterRect(cellOf('0-0').rect),
    );
    for (const c of layout.page.cells.filter(x => x.id !== '0-0')) {
      expect(letterPics(page)).toContainEqual(printedLetterRect(c.rect));
    }
    // Every stroke in the grid is gone, the one over the grey letter too.
    expect(page.some(e => e.type === 0)).toBe(false);
    // The grey S and the black S (1-4) are different pictures.
    const paths = sdk.createPictureElement.mock.calls.map(
      ([p, r]) => [p as string, r] as const,
    );
    const at = (id: string, revealed: boolean) =>
      paths.find(([, r]) =>
        expect
          .objectContaining(
            (revealed ? revealedLetterRect : printedLetterRect)(
              cellOf(id).rect,
            ),
          )
          .asymmetricMatch(r),
      )![0];
    expect(at('0-0', true)).not.toBe(at('1-4', false));
    expect(ctx.lines().join('\n')).toMatch(/"printed":\{"before":1/);
  });

  it('REVEAL on the page opens the reveal screen for this note', async () => {
    setRoute({screen: 'menu'});
    const sdk = fakeSdk(onPuzzle);
    await openReveal(testContext(sdk));
    expect(getRoute()).toMatchObject({
      screen: 'reveal',
      puzzleId: 'sample-1',
      notePath: NOTE,
    });
    expect(sdk.showPluginView).toHaveBeenCalled();
    setRoute({screen: 'menu'});
  });

  it('REVEAL off a puzzle page does nothing', async () => {
    setRoute({screen: 'menu'});
    const sdk = fakeSdk();
    await openReveal(testContext(sdk));
    expect(getRoute()).toEqual({screen: 'menu'});
    expect(sdk.showPluginView).not.toHaveBeenCalled();
  });
});

it('every square of the sample is covered by the layout', () => {
  const ids = new Set(layout.page.cells.map(c => c.id));
  for (const e of SAMPLE_MINI.entries) {
    for (const c of e.cells) {
      expect(ids.has(cellKey(c))).toBe(true);
    }
  }
});

describe('tidyTapMarks (closing REVEAL without a reveal)', () => {
  const reveal = layout.page.zones.find(z => z.id === 'REVEAL')!.rect;
  const tap = strokeWithPoints(
    [
      {x: reveal.left + 150, y: reveal.top + 60},
      {x: reveal.left + 158, y: reveal.top + 66},
    ],
    {numInPage: 90},
  );

  it('leaves the page alone when there is no tap mark', async () => {
    const {sdk, ctx} = setup(grid());
    expect(await tidyTapMarks(ctx)).toBe('No tap marks to tidy.');
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
    expect(sdk.insertPageElements).not.toHaveBeenCalled();
  });

  it('removes the tap mark and redraws our marks', async () => {
    const {sdk, ctx} = setup([...grid(), tap]);
    expect(await tidyTapMarks(ctx)).toBe('Tidied the tap marks.');
    const [nums, created] = sdk.batchUpdatePageElements.mock.calls[0];
    expect(nums).toEqual([90]);
    expect(created.length).toBeGreaterThan(0); // at least the anchor
  });

  it('does nothing off a puzzle page', async () => {
    const sdk = fakeSdk({getCurrentFilePath: async () => ok('/x/Diary.note')});
    const ctx = testContext(sdk);
    expect(await tidyTapMarks(ctx)).toBe('This page is not a puzzle.');
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
  });
});

describe('marks are never redrawn from a state that failed to load', () => {
  const reveal = layout.page.zones.find(z => z.id === 'REVEAL')!.rect;
  const tap = () =>
    strokeWithPoints(
      [
        {x: reveal.left + 150, y: reveal.top + 60},
        {x: reveal.left + 158, y: reveal.top + 66},
      ],
      {numInPage: 95},
    );
  const broken = (sdk: ReturnType<typeof fakeSdk>) => {
    const ctx = testContext(sdk);
    ctx.store.load = async () => {
      throw new Error('disk gone');
    };
    ctx.store.save = jest.fn(async () => undefined);
    return ctx;
  };

  it('tidy leaves the page alone', async () => {
    const sdk = fakeSdk({
      ...onPuzzle,
      getElements: async () => ok([...grid(), tap()]),
    });
    const ctx = broken(sdk);
    expect(await tidyTapMarks(ctx)).toMatch(/Couldn't load/);
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
    expect(sdk.insertPageElements).not.toHaveBeenCalled();
  });

  it('revealSquares leaves the page and the saved state alone', async () => {
    const sdk = fakeSdk({...onPuzzle, getElements: async () => ok(grid())});
    const ctx = broken(sdk);
    expect(await revealSquares(ctx, ['0-0'])).toMatch(/Couldn't load/);
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
    expect(sdk.insertPageElements).not.toHaveBeenCalled();
    expect(ctx.store.save).not.toHaveBeenCalled();
  });

  it('tidy and reveal marks skip a different note than the reveal screen was for', async () => {
    const sdk = fakeSdk({
      ...onPuzzle,
      getElements: async () => ok([...grid(), tap()]),
    });
    const ctx = testContext(sdk);
    const other = '/storage/emulated/0/Note/SupernotePuzzles/Mini - other.note';
    expect(await tidyTapMarks(ctx, other)).toMatch(/different note/);
    expect(await revealSquares(ctx, [], other)).toMatch(/different note/);
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
  });

  it('tidy rewrites nothing when the stable scan drops the tap marks', async () => {
    const sdk = fakeSdk({
      ...onPuzzle,
      getElements: async () => ok([...grid(), tap()]),
      // A list that never matches getElements: tap marks aren't tidied.
      getElementNumList: async () => ok([1]),
    });
    const ctx = testContext(sdk);
    expect(await tidyTapMarks(ctx, NOTE)).toBe('No tap marks to tidy.');
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
    expect(sdk.insertPageElements).not.toHaveBeenCalled();
  });
});

describe('CHECK reads Down entries as rows (M1.3, from P7)', () => {
  type Movable = Tagged & {cell: string};
  let n = 500;
  /** One stroke per square whose private copy can be moved, like the SDK's. */
  function movableGrid(refuseRestore = false): Movable[] {
    return layout.page.cells.map(c => {
      const r = c.rect;
      const acc = listAccessor<Point>([
        {x: r.left + 60, y: r.top + 60},
        {x: r.right - 60, y: r.bottom - 60},
      ]);
      if (refuseRestore) {
        const set = acc.setRange!.bind(acc);
        let writes = 0;
        acc.setRange = async (a: number, b: number, v: Point[]) =>
          ++writes > 1 ? false : set(a, b, v);
      }
      return {
        uuid: `mv-${++n}`,
        type: 0,
        layerNum: 0,
        numInPage: n,
        tag: c.expected,
        cell: c.id,
        stroke: {penType: 10, penColor: 0, points: acc},
      };
    });
  }

  /**
   * Across rows can't be read at all; a Down column reads its 2nd letter as
   * "x"; a Down entry moved into a row reads right; one square reads right.
   */
  const recogniser =
    (rowText = (tags: string) => tags) =>
    async (els: Movable[]) => {
      const tags = els.map(e => e.tag).join('');
      if (els.length === 1) {
        return ok(tags);
      }
      const firsts = await Promise.all(
        els.map(async e => (await e.stroke!.points!.getRange(0, 1))[0]),
      );
      const moved = els.some((e, i) => {
        const r = layout.page.cells.find(c => c.id === e.cell)!.rect;
        return (
          firsts[i].x < r.left ||
          firsts[i].x > r.right ||
          firsts[i].y < r.top ||
          firsts[i].y > r.bottom
        );
      });
      if (moved) {
        return ok(rowText(tags));
      }
      const sameRow = new Set(els.map(e => e.cell.split('-')[0])).size === 1;
      if (sameRow) {
        return ok('');
      }
      return ok([...tags].map((c, i) => (i === 1 ? 'x' : c)).join('\n'));
    };

  const run = (strokes: Movable[], rec = recogniser(), extra = {}) =>
    setup(strokes, {recognize: rec, ...extra});

  it('reads each Down entry as a row, puts the copies back, and needs no single reads', async () => {
    const strokes = movableGrid();
    const before = await Promise.all(
      strokes.map(s => s.stroke!.points!.getRange(0, 2)),
    );
    const {ctx, sdk} = run(strokes);
    expect(await checkPuzzle(ctx)).toMatch(/^Solved!/);
    const log = ctx.lines().join('\n');
    for (const id of ['1D', '2D', '3D', '4D', '6D']) {
      expect(log).toContain(`${id} as a row: mapped`);
    }
    expect(log).not.toMatch(/read on its own|as a column/);
    // 5 across + 5 down calls; no single reads.
    expect(sdk.recognize).toHaveBeenCalledTimes(10);
    const after = await Promise.all(
      strokes.map(s => s.stroke!.points!.getRange(0, 2)),
    );
    expect(after).toEqual(before);
    expect(sdk.saveCurrentNote).not.toHaveBeenCalled();
  });

  it('falls back to the column when the row reading does not map', async () => {
    const {ctx} = run(
      movableGrid(),
      recogniser(() => 'X'),
    );
    const msg = await checkPuzzle(ctx);
    const log = ctx.lines().join('\n');
    expect(log).toContain('1D as a row: not mapped');
    expect(log).toContain('1D as a column: mapped');
    // The column misread is rescued by the square read alone.
    expect(msg).toMatch(/^Solved!/);
  });

  it("stops moving copies after one can't be put back, and still checks", async () => {
    const {ctx, sdk} = run(movableGrid(true));
    const msg = await checkPuzzle(ctx);
    const log = ctx.lines().join('\n');
    expect(log).toMatch(/couldn't be put back.*reading columns from here on/);
    expect(log).toContain('2D as a column: mapped');
    expect(msg).toMatch(/Solved!|entries right/);
    expect(sdk.recognize).toHaveBeenCalled();
  });

  it("reads columns when setRange can't be learnt on scratch strokes", async () => {
    const {ctx} = run(movableGrid(), recogniser(), {
      createStrokeElement: async () => fail(100, 'no element'),
    });
    await checkPuzzle(ctx);
    const log = ctx.lines().join('\n');
    expect(log).toMatch(/couldn't learn setRange/);
    expect(log).toContain('1D as a column: mapped');
    expect(log).not.toContain('as a row');
  });
});

describe('Mini CHECK asks first', () => {
  it('shows the grid as read and checks nothing on Fix it', async () => {
    const {sdk, ctx} = setup(grid(), {confirm: async () => ok(false)});
    expect(await checkPuzzle(ctx)).toBe(NOTHING_CHECKED);
    const [[text]] = sdk.confirm.mock.calls;
    // Every row of the solution, letters spaced, ■ for black squares.
    for (const row of SAMPLE_MINI.solution) {
      expect(text).toContain(row.map(ch => ch || '■').join(' '));
    }
    expect(text).not.toMatch(/Read two ways/);
    expect(sdk.insertPageElements).not.toHaveBeenCalled();
    expect(sdk.batchUpdatePageElements).not.toHaveBeenCalled();
  });

  it('asks again only when what was read changed', async () => {
    const {sdk, ctx} = setup(grid());
    await checkPuzzle(ctx);
    await checkPuzzle(ctx);
    expect(sdk.confirm).toHaveBeenCalledTimes(1);
  });

  it('marks empty and unread squares, and lists squares read two ways', () => {
    const across = SAMPLE_MINI.entries.find(e => e.direction === 'across')!;
    const [a, b] = across.cells;
    const down = SAMPLE_MINI.entries.find(
      e =>
        e.direction === 'down' &&
        e.cells.some(c => c.row === a.row && c.col === a.col),
    )!;
    const g = readGrid(SAMPLE_MINI, {
      [cellKey(a)]: {hasInk: true, across: 'n', down: 'h'},
      [cellKey(b)]: {hasInk: true, across: '?'},
    });
    expect(g.inked).toBe(true);
    const row = g.rows[a.row].split(' ');
    expect(row[a.col]).toBe('N');
    expect(row[b.col]).toBe('?');
    expect(g.twoWays).toEqual([
      `${across.number}A/${down.number}D: N across, H down`,
    ]);
    expect(gridPromptLines(g)).toContain('Read two ways:');
    expect(readGrid(SAMPLE_MINI, {}).inked).toBe(false);
  });
});
