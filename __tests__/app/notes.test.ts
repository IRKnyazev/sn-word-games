import {
  createGameNote,
  existingGameNote,
  MAKE_FROM_A_NOTE,
  openItYourself,
  recentGameNote,
  shiftDate,
  type GameNoteKey,
} from '../../src/app/notes';
import {fail, fakeSdk, ok, testContext} from '../helpers/fakes';

const ROOT = '/storage/emulated/0';
const KEY: GameNoteKey = {
  game: 'Midi',
  date: '2026-12-08',
  oldKey: 'nyt-midi-2026-12-08',
};
const DAY = `${ROOT}/Document/Games/Daily Puzzles/2026-12-08/Midi.note`;
/** Where builds 1099–1105 made it. */
const D1 = `${ROOT}/Document/Games/2026-12-08/Midi.note`;
const OLD = `${ROOT}/Note/SupernotePuzzles/Midi - nyt-midi-2026-12-08.note`;
const TEMPLATE = `${ROOT}/MyStyle/SupernotePuzzles/midi-x.png`;

describe('existingGameNote', () => {
  it('finds nothing before the game is made', async () => {
    const ctx = testContext();
    expect(await existingGameNote(ctx, KEY)).toBeNull();
  });

  it('finds the Daily Puzzles note first, then the day folder under Games, then the old folder', async () => {
    const ctx = testContext();
    const files = ctx.files as any;
    files.written.set(OLD, '');
    expect(await existingGameNote(ctx, KEY)).toBe(OLD);
    files.written.set(D1, '');
    expect(await existingGameNote(ctx, KEY)).toBe(D1);
    files.written.set(DAY, '');
    expect(await existingGameNote(ctx, KEY)).toBe(DAY);
  });
});

describe('createGameNote', () => {
  it('makes the day folder and the note in it, and logs only the folder', async () => {
    const ctx = testContext();
    expect(await createGameNote(ctx, KEY, TEMPLATE)).toEqual({path: DAY});
    expect(ctx.files.mkdir).toHaveBeenCalledWith(
      `${ROOT}/Document/Games/Daily Puzzles/2026-12-08`,
    );
    expect(ctx.sdk.createNote).toHaveBeenCalledWith({
      notePath: DAY,
      template: TEMPLATE,
      mode: 0,
      isPortrait: true,
    });
    const log = ctx.lines().join('\n');
    expect(log).toMatch(/createNote ok/);
    expect(log).toContain('Document/Games/Daily Puzzles/2026-12-08');
    expect(log).not.toContain(ROOT);
  });

  it('says to open a note first when both folders answer 102', async () => {
    const createNote = jest.fn(async (_p: {notePath: string}) =>
      fail(102, 'not allowed'),
    );
    const ctx = testContext(fakeSdk({createNote}));
    expect(await createGameNote(ctx, KEY, TEMPLATE)).toEqual({
      message: MAKE_FROM_A_NOTE,
    });
    expect(createNote.mock.calls.map(c => c[0].notePath)).toEqual([DAY, OLD]);
    expect(ctx.lines().join('\n')).toMatch(/createNote .*102/);
  });

  it('uses the old folder if only Documents answers 102', async () => {
    const createNote = jest
      .fn()
      .mockResolvedValueOnce(fail(102, 'not allowed'))
      .mockResolvedValueOnce(ok(undefined));
    const ctx = testContext(fakeSdk({createNote}));
    expect(await createGameNote(ctx, KEY, TEMPLATE)).toEqual({path: OLD});
  });

  it('falls back to the old notes folder if the day folder fails', async () => {
    const createNote = jest
      .fn()
      .mockResolvedValueOnce(fail(-1, 'no'))
      .mockResolvedValueOnce(ok(undefined));
    const ctx = testContext(fakeSdk({createNote}));
    expect(await createGameNote(ctx, KEY, TEMPLATE)).toEqual({path: OLD});
    expect(createNote.mock.calls.map(c => c[0].notePath)).toEqual([DAY, OLD]);
    expect(ctx.lines().join('\n')).toMatch(/old notes folder/);
  });

  it('falls back to the old notes folder if the day folder cannot be made', async () => {
    const ctx = testContext();
    (ctx.files.mkdir as jest.Mock).mockRejectedValueOnce(new Error('denied'));
    expect(await createGameNote(ctx, KEY, TEMPLATE)).toEqual({path: OLD});
    expect(ctx.sdk.createNote).toHaveBeenCalledTimes(1);
  });

  it('says what went wrong when both fail', async () => {
    const createNote = jest.fn(async () => fail(-1, 'no'));
    const ctx = testContext(fakeSdk({createNote}));
    const r = await createGameNote(ctx, KEY, TEMPLATE);
    expect(r).toEqual({
      message: expect.stringMatching(/^Couldn't create the note/),
    });
  });
});

describe('from a PDF: a recent game note opened first (owner, build 1115)', () => {
  /** createNote answers 102 until a note is reported open. */
  function fromPdf(notes: string[]) {
    let open = '/storage/emulated/0/Document/manual.pdf';
    const createNote = jest.fn(async (_p: {notePath: string}) =>
      open.endsWith('.note') ? ok(undefined) : fail(102, 'not allowed'),
    );
    const sdk = fakeSdk({
      createNote,
      getCurrentFilePath: async () => ok(open),
      openNote: jest.fn(async (path: string) => {
        open = path;
        return ok(undefined);
      }),
    });
    const ctx = testContext(sdk);
    for (const n of notes) {
      (ctx.files as any).written.set(n, '');
    }
    return {ctx, sdk, createNote};
  }
  const wordleDaysAgo = (n: number) =>
    `${ROOT}/Document/Games/Daily Puzzles/${shiftDate(
      '2026-12-08',
      -n,
    )}/Wordle.note`;

  it('opens the newest game note of the last two weeks, then makes the new one', async () => {
    const {ctx, sdk, createNote} = fromPdf([
      wordleDaysAgo(9),
      wordleDaysAgo(3),
    ]);
    expect(await createGameNote(ctx, KEY, TEMPLATE)).toEqual({path: DAY});
    expect(sdk.closePluginView).toHaveBeenCalled();
    expect(sdk.openNote).toHaveBeenCalledWith(wordleDaysAgo(3), 0);
    expect(createNote.mock.calls.map(c => c[0].notePath)).toEqual([DAY, DAY]);
    const log = ctx.lines().join('\n');
    expect(log).toMatch(
      /opening a game note first.*"game":"Wordle","daysBack":3/,
    );
    expect(log).not.toContain('manual');
    expect(log).not.toContain(wordleDaysAgo(3));
  });

  it('finds notes made in the day folders of builds 1099–1105 too', async () => {
    const {ctx, sdk} = fromPdf([`${ROOT}/Document/Games/2026-12-01/Mini.note`]);
    expect(await createGameNote(ctx, KEY, TEMPLATE)).toEqual({path: DAY});
    expect(sdk.openNote).toHaveBeenCalledWith(
      `${ROOT}/Document/Games/2026-12-01/Mini.note`,
      0,
    );
  });

  it('says to open a note first when there is none from the last two weeks', async () => {
    const {ctx, sdk} = fromPdf([wordleDaysAgo(15)]);
    expect(await createGameNote(ctx, KEY, TEMPLATE)).toEqual({
      message: MAKE_FROM_A_NOTE,
    });
    expect(sdk.openNote).not.toHaveBeenCalled();
    expect(await recentGameNote(ctx, '2026-12-08')).toBeNull();
  });

  it('counts dates across months', () => {
    expect(shiftDate('2026-12-01', -1)).toBe('2026-11-30');
    expect(shiftDate('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftDate('2026-01-01', -1)).toBe('2025-12-31');
  });
});

describe('openItYourself', () => {
  it('names the note and the folder as the owner finds them', () => {
    expect(openItYourself(DAY, ROOT)).toBe(
      'Made "Midi"; open it from Document/Games/Daily Puzzles/2026-12-08.',
    );
  });
});
