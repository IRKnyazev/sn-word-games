import {MC_HINT_ZONE, MC_HINT_ZONES} from '../../src/layout/mc';
import {MIDI_TAB_ZONES} from '../../src/layout/mini';
import {createMotionHandler, PUZZLE_ZONES} from '../../src/probes/p4';
import {fail, fakeSdk, ok, testContext} from '../helpers/fakes';

const zone = (id: string) => PUZZLE_ZONES.find(z => z.id === id)!.rect;
const centreOf = (id: string) => {
  const r = zone(id);
  return {x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2};
};
const noActions = () => ({
  check: jest.fn(async () => ({ok: true, summary: 'checked'})),
  reveal: jest.fn(async () => undefined),
});
const flush = () => new Promise<void>(r => setImmediate(() => r()));

function tapAt(
  handler: (ev: any) => void,
  p: {x: number; y: number},
  toolType = 1,
) {
  handler({action: 0, ...p, toolType, pointerCount: 1});
  handler({action: 1, ...p, toolType, pointerCount: 1});
}

const GAME_NOTE = '/storage/emulated/0/Document/Games/2026-12-08/Mini.note';
const onGame = {
  getCurrentFilePath: async () => ok(GAME_NOTE),
  getNotePageTemplate: async () =>
    ok({name: 'user_mini-nyt-2026-12-08-0123456789', md5: 'x'}),
};

describe('page buttons', () => {
  it('ignores pen moves without touching the SDK', () => {
    const sdk = fakeSdk(onGame);
    const ctx = testContext(sdk);
    const handler = createMotionHandler(ctx, noActions());
    for (let i = 0; i < 100; i++) {
      handler({action: 2, x: 100 + i, y: 100, toolType: 2});
    }
    expect(sdk.getCurrentFilePath).not.toHaveBeenCalled();
    expect(ctx.lines()).toHaveLength(0);
  });

  it('ignores hover and other non-tap actions', () => {
    const sdk = fakeSdk(onGame);
    const ctx = testContext(sdk);
    const handler = createMotionHandler(ctx, noActions());
    for (const action of [2, 7, 9, 10]) {
      handler({action, ...centreOf('CHECK'), toolType: 2});
    }
    expect(sdk.getCurrentFilePath).not.toHaveBeenCalled();
  });

  it('CHECK on a game note in its day folder runs and shows its summary', async () => {
    const sdk = fakeSdk(onGame);
    const ctx = testContext(sdk);
    const actions = noActions();
    const handler = createMotionHandler(ctx, actions);
    tapAt(handler, centreOf('CHECK'), 2);
    await flush();
    await flush();
    expect(actions.check).toHaveBeenCalledTimes(1);
    expect(sdk.showDialog).toHaveBeenCalledWith('checked', true);
    expect(
      ctx
        .lines()
        .some(l => l.includes('tap CHECK by pen') && l.includes('FIRE')),
    ).toBe(true);
  });

  it('two quick taps fire once', async () => {
    const sdk = fakeSdk(onGame);
    const ctx = testContext(sdk);
    const actions = noActions();
    const handler = createMotionHandler(ctx, actions);
    tapAt(handler, centreOf('CHECK'));
    tapAt(handler, centreOf('CHECK'));
    await flush();
    await flush();
    expect(actions.check).toHaveBeenCalledTimes(1);
    expect(ctx.state.tapSince).toBe(0);
  });

  it('stays silent on other notes and in documents, and logs nothing', async () => {
    for (const path of [
      '/storage/emulated/0/Note/Diary.note',
      '/storage/emulated/0/Document/My Taxes 2026.pdf',
      '/storage/emulated/0/Note/SupernotePuzzles/Probe 2026-11-27 101500.note',
    ]) {
      const sdk = fakeSdk({getCurrentFilePath: async () => ok(path)});
      const ctx = testContext(sdk);
      const actions = noActions();
      const handler = createMotionHandler(ctx, actions);
      tapAt(handler, centreOf('CHECK'));
      tapAt(handler, centreOf('REVEAL'));
      await flush();
      await flush();
      expect(actions.check).not.toHaveBeenCalled();
      expect(actions.reveal).not.toHaveBeenCalled();
      expect(sdk.showDialog).not.toHaveBeenCalled();
      expect(ctx.lines()).toHaveLength(0);
    }
  });

  it('ignores taps that pass through the top menu (canHandwrite false)', async () => {
    const sdk = fakeSdk({...onGame, canHandwrite: async () => ok(false)});
    const ctx = testContext(sdk);
    const actions = noActions();
    const handler = createMotionHandler(ctx, actions);
    tapAt(handler, centreOf('CHECK'));
    await flush();
    expect(actions.check).not.toHaveBeenCalled();
    expect(sdk.showDialog).not.toHaveBeenCalled();
  });

  it('ignores taps when the note app is not on screen (118, e.g. the file manager keyboard)', async () => {
    const sdk = fakeSdk({
      ...onGame,
      canHandwrite: async () => fail(118, 'The handwriting app is not open'),
    });
    const ctx = testContext(sdk);
    const actions = noActions();
    const handler = createMotionHandler(ctx, actions);
    tapAt(handler, centreOf('CHECK'));
    await flush();
    expect(actions.check).not.toHaveBeenCalled();
  });

  it('debounces a second tap within 2 s', async () => {
    let t = 0;
    const sdk = fakeSdk(onGame);
    const ctx = testContext(sdk, {now: () => t});
    const actions = noActions();
    const handler = createMotionHandler(ctx, actions);
    t = 10_000;
    tapAt(handler, centreOf('CHECK'));
    await flush();
    await flush();
    t = 11_000;
    tapAt(handler, centreOf('CHECK'));
    await flush();
    await flush();
    t = 13_000;
    tapAt(handler, centreOf('CHECK'));
    await flush();
    await flush();
    expect(actions.check).toHaveBeenCalledTimes(2);
  });
});

describe('a dialog never holds the page buttons (owner, build 1112)', () => {
  it("CHECK's result dialog isn't waited for: a dialog closed some other way frees the page", async () => {
    const sdk = fakeSdk({
      ...onGame,
      // Never answers, as a dialog closed without OK may not.
      showDialog: () => new Promise(() => undefined),
    });
    const ctx = testContext(sdk);
    const actions = noActions();
    const handler = createMotionHandler(ctx, actions);
    tapAt(handler, centreOf('CHECK'), 2);
    await flush();
    await flush();
    expect(sdk.showDialog).toHaveBeenCalledWith('checked', true);
    expect(ctx.state.tapSince).toBe(0);
    tapAt(handler, centreOf('REVEAL'), 2);
    await flush();
    await flush();
    expect(actions.reveal).toHaveBeenCalledTimes(1);
  });

  it('a tap while another is handled is logged as dropped on a game note', async () => {
    let finish: () => void = () => undefined;
    const sdk = fakeSdk(onGame);
    const ctx = testContext(sdk);
    const actions = {
      ...noActions(),
      check: jest.fn(
        () =>
          new Promise<{ok: boolean; summary: string}>(r => {
            finish = () => r({ok: true, summary: 'checked'});
          }),
      ),
    };
    const handler = createMotionHandler(ctx, actions);
    tapAt(handler, centreOf('CHECK'), 2);
    await flush();
    tapAt(handler, centreOf('REVEAL'), 2);
    await flush();
    await flush();
    expect(actions.reveal).not.toHaveBeenCalled();
    expect(
      ctx
        .lines()
        .some(l =>
          /tap REVEAL by pen → dropped: the tap before is still being handled \{"forMs":\d+\}/.test(
            l,
          ),
        ),
    ).toBe(true);
    finish();
    await flush();
    await flush();
    expect(ctx.state.tapSince).toBe(0);
  });

  it('a dropped tap on another note or a document stays unlogged', async () => {
    const sdk = fakeSdk({
      getCurrentFilePath: async () => ok('/storage/emulated/0/Note/Diary.note'),
    });
    const ctx = testContext(sdk);
    const handler = createMotionHandler(ctx, noActions());
    ctx.state.tapSince = ctx.now();
    tapAt(handler, centreOf('CHECK'));
    await flush();
    await flush();
    expect(ctx.lines()).toHaveLength(0);
  });
});

describe('page buttons on puzzle notes', () => {
  const NOTE = '/storage/emulated/0/Note/SupernotePuzzles/Mini - sample-1.note';
  const onPuzzle = {
    getCurrentFilePath: async () => ok(NOTE),
    getNotePageTemplate: async () =>
      ok({name: 'user_mini-sample-1-0123456789', md5: 'x'}),
  };

  it('are just page on another page of the note (scratch work)', async () => {
    const sdk = fakeSdk({
      ...onPuzzle,
      getNotePageTemplate: async () => ok({name: 'user_lined', md5: 'x'}),
    });
    const ctx = testContext(sdk);
    const actions = noActions();
    const handler = createMotionHandler(ctx, actions);
    tapAt(handler, centreOf('CHECK'));
    tapAt(handler, centreOf('REVEAL'));
    await flush();
    await flush();
    expect(actions.check).not.toHaveBeenCalled();
    expect(actions.reveal).not.toHaveBeenCalled();
    expect(ctx.lines().join('\n')).toMatch(/another page/);
  });

  it('the right-hand button is CHECK and shows its summary', async () => {
    const sdk = fakeSdk(onPuzzle);
    const ctx = testContext(sdk);
    const actions = {
      ...noActions(),
      check: jest.fn(async () => ({
        ok: true,
        summary: '9 of 10 entries right.',
      })),
    };
    const handler = createMotionHandler(ctx, actions);
    tapAt(handler, centreOf('CHECK'));
    await flush();
    await flush();
    expect(actions.check).toHaveBeenCalledTimes(1);
    expect(sdk.showDialog).toHaveBeenCalledWith('9 of 10 entries right.', true);
  });

  it('the left-hand button is REVEAL and opens the view (no dialog)', async () => {
    const sdk = fakeSdk(onPuzzle);
    const ctx = testContext(sdk);
    const actions = noActions();
    const handler = createMotionHandler(ctx, actions);
    tapAt(handler, centreOf('REVEAL'));
    await flush();
    expect(actions.reveal).toHaveBeenCalledTimes(1);
    expect(sdk.showDialog).not.toHaveBeenCalled();
  });

  it('restarts the debounce once REVEAL is done', async () => {
    let t = 0;
    const sdk = fakeSdk(onPuzzle);
    const ctx = testContext(sdk, {now: () => t});
    const reveal = jest.fn(async () => {
      t = 15_000; // the question and the letter took 5 s
    });
    const handler = createMotionHandler(ctx, {...noActions(), reveal});
    t = 10_000;
    tapAt(handler, centreOf('REVEAL'));
    await flush();
    expect(reveal).toHaveBeenCalledTimes(1);
    expect(ctx.state.lastFireAt).toBe(15_000);
  });
});

describe('the Midi tabs', () => {
  const MIDI =
    '/storage/emulated/0/Note/SupernotePuzzles/Midi - nyt-midi-2026-11-29.note';
  const MINI = '/storage/emulated/0/Note/SupernotePuzzles/Mini - sample-1.note';
  const tabCentre = (id: string) => {
    const r = MIDI_TAB_ZONES.find(z => z.id === id)!.rect;
    return {x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2};
  };
  const page = (path: string, template: string) =>
    fakeSdk({
      getCurrentFilePath: async () => ok(path),
      getNotePageTemplate: async () => ok({name: template, md5: 'x'}),
    });

  it('DOWN and ACROSS switch the list on a Midi, quietly', async () => {
    const sdk = page(MIDI, 'user_midi-L2c150s1-nyt-midi-2026-11-29-0123456789');
    const ctx = testContext(sdk);
    const clues = jest.fn(async () => ({ok: true, summary: ''}));
    const handler = createMotionHandler(ctx, {...noActions(), clues});
    tapAt(handler, tabCentre('DOWN'));
    await flush();
    await flush();
    expect(clues).toHaveBeenCalledWith('down', undefined);
    expect(sdk.showDialog).not.toHaveBeenCalled();
  });

  it('a pen tap says where the pen touched (its dot is waited for)', async () => {
    const sdk = page(MIDI, 'user_midi-L3c150s1-nyt-midi-2026-11-29-0123456789');
    const ctx = testContext(sdk);
    const clues = jest.fn(async () => ({ok: true, summary: ''}));
    const handler = createMotionHandler(ctx, {...noActions(), clues});
    tapAt(handler, tabCentre('ACROSS'), 2);
    await flush();
    await flush();
    expect(clues).toHaveBeenCalledWith('across', tabCentre('ACROSS'));
  });

  describe('quick taps (build 1072: dropped, the screen unchanged)', () => {
    const L3 = 'user_midi-L3c150s1-nyt-midi-2026-11-29-0123456789';
    /** A switch that runs until `finish` is called. */
    function slowClues() {
      const finish: (() => void)[] = [];
      const clues = jest.fn(
        () =>
          new Promise<{ok: boolean; summary: string}>(resolve => {
            finish.push(() => resolve({ok: true, summary: ''}));
          }),
      );
      return {clues, finish};
    }
    const settle = async () => {
      for (let i = 0; i < 6; i++) {
        await flush();
      }
    };

    it('a tab tap during a switch waits for it, then runs (the latest only)', async () => {
      const sdk = page(MIDI, L3);
      const ctx = testContext(sdk);
      const {clues, finish} = slowClues();
      const handler = createMotionHandler(ctx, {...noActions(), clues});
      tapAt(handler, tabCentre('DOWN'));
      await settle();
      expect(clues).toHaveBeenCalledTimes(1);
      tapAt(handler, tabCentre('DOWN'));
      tapAt(handler, tabCentre('ACROSS'));
      await settle();
      expect(clues).toHaveBeenCalledTimes(1);
      finish[0]();
      await settle();
      expect(clues).toHaveBeenCalledTimes(2);
      expect(clues).toHaveBeenLastCalledWith('across', undefined, true);
      expect(ctx.lines().join('\n')).toMatch(
        /tap ACROSS .*FIRE.*"waited":true/,
      );
      finish[1]();
      await settle();
      expect(ctx.state.tapSince).toBe(0);
    });

    it('a second pen tap on the tab that is switching runs too (its switch removes its dot; build 1073)', async () => {
      const sdk = page(MIDI, L3);
      const ctx = testContext(sdk);
      const {clues, finish} = slowClues();
      const handler = createMotionHandler(ctx, {...noActions(), clues});
      tapAt(handler, tabCentre('DOWN'), 2);
      await settle();
      tapAt(handler, tabCentre('DOWN'), 2);
      finish[0]();
      await settle();
      expect(clues).toHaveBeenCalledTimes(2);
      // It waited, so its switch reads once for the dot, not for 1.5 s.
      expect(clues).toHaveBeenLastCalledWith('down', tabCentre('DOWN'), true);
      finish[1]();
      await settle();
      expect(ctx.state.tapSince).toBe(0);
    });

    it("the tabs aren't debounced, and don't hold back CHECK", async () => {
      let t = 10_000;
      const sdk = page(MIDI, L3);
      const ctx = testContext(sdk, {now: () => t});
      const clues = jest.fn(async () => ({ok: true, summary: ''}));
      const check = jest.fn(async () => ({ok: true, summary: 'x'}));
      const handler = createMotionHandler(ctx, {
        ...noActions(),
        check,
        clues,
      });
      tapAt(handler, tabCentre('DOWN'));
      await settle();
      t += 500;
      tapAt(handler, tabCentre('ACROSS'));
      await settle();
      t += 500;
      tapAt(handler, tabCentre('ACROSS'));
      await settle();
      expect(clues.mock.calls).toEqual([
        ['down', undefined],
        ['across', undefined],
        ['across', undefined],
      ]);
      t += 500;
      tapAt(handler, centreOf('CHECK'));
      await settle();
      expect(check).toHaveBeenCalledTimes(1);
      // CHECK's own double tap still is.
      t += 500;
      tapAt(handler, centreOf('CHECK'));
      await settle();
      expect(check).toHaveBeenCalledTimes(1);
    });
  });

  it('are just page on a Mini', async () => {
    const sdk = page(MINI, 'user_mini-sample-1-0123456789');
    const ctx = testContext(sdk);
    const clues = jest.fn(async () => ({ok: true, summary: ''}));
    const handler = createMotionHandler(ctx, {...noActions(), clues});
    tapAt(handler, tabCentre('DOWN'));
    await flush();
    await flush();
    expect(clues).not.toHaveBeenCalled();
  });
});

describe('HINT on a Minute Cryptic', () => {
  const MC =
    '/storage/emulated/0/Note/SupernotePuzzles/Minute Cryptic - 2026-11-27.note';
  const MIDI =
    '/storage/emulated/0/Note/SupernotePuzzles/Midi - nyt-midi-2026-11-29.note';
  const r = MC_HINT_ZONE.rect;
  // Between the Midi's tabs: HINT's alone.
  const middle = {x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2};
  // Over the Midi's ACROSS tab too.
  const overAcross = {x: r.left + 40, y: middle.y};
  const page = (path: string, template: string) =>
    fakeSdk({
      getCurrentFilePath: async () => ok(path),
      getNotePageTemplate: async () => ok({name: template, md5: 'x'}),
    });
  const mcPage = () => page(MC, 'user_mc1-2026-11-27-0123456789');

  it('shows the hint', async () => {
    const sdk = mcPage();
    const ctx = testContext(sdk);
    const hint = jest.fn(async () => ({ok: true, summary: 'Hint 1 of 3'}));
    const clues = jest.fn(async () => ({ok: true, summary: ''}));
    const handler = createMotionHandler(ctx, {...noActions(), hint, clues});
    tapAt(handler, overAcross, 2);
    await flush();
    await flush();
    expect(hint).toHaveBeenCalledTimes(1);
    expect(clues).not.toHaveBeenCalled();
    expect(sdk.showDialog).toHaveBeenCalledWith('Hint 1 of 3', true);
  });

  it('tells the game which hint button was tapped', async () => {
    const at = (z: {rect: typeof r}) => ({
      x: (z.rect.left + z.rect.right) / 2,
      y: middle.y,
    });
    const taps: [{x: number; y: number}, string][] = [
      ...MC_HINT_ZONES.map(
        z => [at(z), z.id] as [{x: number; y: number}, string],
      ),
      // HINT's edge, outside the middle button: HINT (older pages).
      [{x: r.left + 5, y: middle.y}, 'HINT'],
    ];
    for (const [p, id] of taps) {
      const sdk = page(MC, 'user_mc4-2026-11-27-0123456789');
      const hint = jest.fn(async (_zone: string) => ({ok: true, summary: ''}));
      const handler = createMotionHandler(testContext(sdk), {
        ...noActions(),
        hint,
      });
      tapAt(handler, p, 2);
      await flush();
      await flush();
      expect(hint.mock.calls).toEqual([[id]]);
      expect(sdk.showDialog).not.toHaveBeenCalled();
    }
  });

  it('debounces a double tap on one hint button, not a tap on another', async () => {
    let t = 10_000;
    const sdk = page(MC, 'user_mc4-2026-11-27-0123456789');
    const hint = jest.fn(async (_zone: string) => ({ok: true, summary: ''}));
    const handler = createMotionHandler(testContext(sdk, {now: () => t}), {
      ...noActions(),
      hint,
    });
    const at = (z: {rect: typeof r}) => ({
      x: (z.rect.left + z.rect.right) / 2,
      y: middle.y,
    });
    const [first, second] = MC_HINT_ZONES;
    for (const [dt, z] of [
      [0, first],
      [1000, first],
      [1000, second],
      [2500, second],
    ] as const) {
      t += dt;
      tapAt(handler, at(z), 2);
      await flush();
      await flush();
    }
    expect(hint.mock.calls).toEqual([[first.id], [second.id], [second.id]]);
  });

  it('is quiet when the owner closed the question', async () => {
    const sdk = mcPage();
    const ctx = testContext(sdk);
    const hint = jest.fn(async () => ({ok: true, summary: ''}));
    const handler = createMotionHandler(ctx, {...noActions(), hint});
    tapAt(handler, middle);
    await flush();
    await flush();
    expect(hint).toHaveBeenCalledTimes(1);
    expect(sdk.showDialog).not.toHaveBeenCalled();
  });

  it('CHECK and REVEAL work there as on every game', async () => {
    const sdk = mcPage();
    const ctx = testContext(sdk);
    const actions = noActions();
    const handler = createMotionHandler(ctx, actions);
    tapAt(handler, centreOf('REVEAL'));
    await flush();
    expect(actions.reveal).toHaveBeenCalledTimes(1);
  });

  it('is a tab on a Midi, and just page on a Mini', async () => {
    const midi = page(
      MIDI,
      'user_midi-L2c150s1-nyt-midi-2026-11-29-0123456789',
    );
    const hint = jest.fn(async () => ({ok: true, summary: 'x'}));
    const clues = jest.fn(async () => ({ok: true, summary: ''}));
    const h1 = createMotionHandler(testContext(midi), {
      ...noActions(),
      hint,
      clues,
    });
    tapAt(h1, overAcross);
    await flush();
    await flush();
    expect(clues).toHaveBeenCalledWith('across', undefined);

    const mini = page(
      '/storage/emulated/0/Note/SupernotePuzzles/Mini - sample-1.note',
      'user_mini-sample-1-0123456789',
    );
    const h2 = createMotionHandler(testContext(mini), {...noActions(), hint});
    tapAt(h2, middle);
    await flush();
    await flush();
    expect(hint).not.toHaveBeenCalled();
    expect(mini.showDialog).not.toHaveBeenCalled();
  });
});

describe('a dot on a crossword page: numbers and clues (owner, build 1112)', () => {
  const at = {x: 700, y: 900};
  const withSelect = (
    res: {ok: boolean; summary: string} | null = {ok: true, summary: ''},
  ) => ({
    ...noActions(),
    select: jest.fn(async () => res),
  });

  it('asks the game what a pen dot touched, with where the pen touched', async () => {
    const sdk = fakeSdk(onGame);
    const ctx = testContext(sdk);
    const actions = withSelect();
    const handler = createMotionHandler(ctx, actions);
    tapAt(handler, at, 2);
    await flush();
    expect(actions.select).toHaveBeenCalledWith(at, at);
    // A finger leaves no dot.
    await flush();
    tapAt(handler, at, 1);
    await flush();
    expect(actions.select).toHaveBeenLastCalledWith(at, undefined);
    expect(actions.check).not.toHaveBeenCalled();
  });

  it("shows a number's clues without logging them", async () => {
    const sdk = fakeSdk(onGame);
    const ctx = testContext(sdk);
    const handler = createMotionHandler(
      ctx,
      withSelect({ok: true, summary: '1 Across (5)\nA SECRET CLUE'}),
    );
    tapAt(handler, at, 1);
    await flush();
    expect(sdk.showDialog).toHaveBeenCalledWith(
      '1 Across (5)\nA SECRET CLUE',
      true,
    );
    expect(ctx.lines().join('\n')).not.toMatch(/SECRET/);
  });

  it('says nothing, and logs nothing, when the dot touched no number or clue', async () => {
    const sdk = fakeSdk(onGame);
    const ctx = testContext(sdk);
    const actions = withSelect(null);
    const handler = createMotionHandler(ctx, actions);
    tapAt(handler, at, 2);
    await flush();
    expect(actions.select).toHaveBeenCalled();
    expect(sdk.showDialog).not.toHaveBeenCalled();
    expect(ctx.lines()).toHaveLength(0);
  });

  it('leaves writing alone: a stroke that strays never asks', async () => {
    const sdk = fakeSdk(onGame);
    const ctx = testContext(sdk);
    const actions = withSelect();
    const handler = createMotionHandler(ctx, actions);
    handler({action: 0, ...at, toolType: 2, pointerCount: 1});
    handler({action: 2, x: at.x + 40, y: at.y + 10, toolType: 2});
    handler({action: 1, ...at, toolType: 2, pointerCount: 1});
    await flush();
    expect(sdk.getCurrentFilePath).not.toHaveBeenCalled();
    expect(actions.select).not.toHaveBeenCalled();
  });

  it('is silent on other games, other notes and documents', async () => {
    for (const path of [
      '/storage/emulated/0/Document/Games/2026-12-08/Wordle.note',
      '/storage/emulated/0/Note/Diary.note',
      '/storage/emulated/0/Document/Book.pdf',
    ]) {
      const sdk = fakeSdk({getCurrentFilePath: async () => ok(path)});
      const ctx = testContext(sdk);
      const actions = withSelect();
      const handler = createMotionHandler(ctx, actions);
      tapAt(handler, at, 2);
      await flush();
      expect(actions.select).not.toHaveBeenCalled();
      expect(ctx.lines()).toHaveLength(0);
    }
  });

  it('waits for nothing: through the top menu, or while a run is going, it does nothing', async () => {
    const menu = fakeSdk({...onGame, canHandwrite: async () => ok(false)});
    const a1 = withSelect();
    tapAt(createMotionHandler(testContext(menu), a1), at, 2);
    await flush();
    expect(a1.select).not.toHaveBeenCalled();
    const sdk = fakeSdk(onGame);
    const ctx = testContext(sdk);
    ctx.state.tryBegin('CHECK', ctx.now());
    const a2 = withSelect();
    tapAt(createMotionHandler(ctx, a2), at, 2);
    await flush();
    expect(a2.select).not.toHaveBeenCalled();
  });

  it('a dot while another tap is handled waits for it (the latest only), unlogged', async () => {
    // Owner, build 1115: quick clue taps were let go and left their dots.
    const sdk = fakeSdk(onGame);
    const ctx = testContext(sdk);
    const finish: (() => void)[] = [];
    const actions = {
      ...withSelect(),
      check: jest.fn(
        () =>
          new Promise<{ok: boolean; summary: string}>(resolve => {
            finish.push(() => resolve({ok: true, summary: 'checked'}));
          }),
      ),
    };
    const handler = createMotionHandler(ctx, actions);
    tapAt(handler, centreOf('CHECK'), 2);
    for (let i = 0; i < 4; i++) {
      await flush();
    }
    expect(actions.check).toHaveBeenCalledTimes(1);
    const later = {x: at.x + 100, y: at.y};
    tapAt(handler, at, 2);
    tapAt(handler, later, 2);
    await flush();
    expect(actions.select).not.toHaveBeenCalled();
    finish[0]();
    for (let i = 0; i < 6; i++) {
      await flush();
    }
    expect(actions.select).toHaveBeenCalledTimes(1);
    expect(actions.select).toHaveBeenCalledWith(later, later);
    expect(ctx.lines().join('\n')).not.toMatch(/dropped/);
  });
});
