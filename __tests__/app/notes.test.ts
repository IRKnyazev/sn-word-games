import {
  createGameNote,
  existingGameNote,
  MAKE_FROM_A_NOTE,
  openItYourself,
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

describe('openItYourself', () => {
  it('names the note and the folder as the owner finds them', () => {
    expect(openItYourself(DAY, ROOT)).toBe(
      'Made "Midi"; open it from Document/Games/Daily Puzzles/2026-12-08.',
    );
  });
});
