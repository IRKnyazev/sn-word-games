/**
 * Where game notes live: one folder per day (owner, 2026-12-08) under
 * Daily Puzzles (owner, 2026-12-09): Document/Games/Daily Puzzles/<date>/
 * Mini.note, Midi.note, Wordle.note, Minute Cryptic.note. Notes made
 * before stay where they were (Document/Games/<date>/, or
 * Note/SupernotePuzzles) and are reopened and played there.
 */
import type {ProbeContext} from '../probes/context';
import {
  dayGameNotePath,
  gameNotePath,
  gamesDir,
  noteDir,
  oldGameNotePath,
  shownFolder,
  type GameNoteName,
} from '../sdk/paths';
import {describe} from '../sdk/result';

const TAG = 'notes';

/** Which game note, and what the old notes folder called it. */
export interface GameNoteKey {
  game: GameNoteName;
  /** The puzzle's date: its day's folder. */
  date: string;
  /** Its name in the old folder: the date, or a Mini's or Midi's puzzle id. */
  oldKey: string;
}

/** The game's note if it was made already: in Daily Puzzles, its day's folder under Games, else the old notes folder. */
export async function existingGameNote(
  ctx: ProbeContext,
  k: GameNoteKey,
): Promise<string | null> {
  const root = ctx.files.externalRoot;
  for (const path of [
    gameNotePath(k.game, k.date, root),
    dayGameNotePath(k.game, k.date, root),
    oldGameNotePath(k.game, k.oldKey, root),
  ]) {
    if (await ctx.files.exists(path)) {
      return path;
    }
  }
  return null;
}

/** Said when the Supernote won't make a note from where the menu was opened. */
export const MAKE_FROM_A_NOTE =
  "Couldn't make the game from here: the Supernote makes new notes only while a note is open, and no puzzle note of the last two weeks could be opened first. Open any note, then Puzzles → Play.";

/** How long a note just opened may take to be reported open. */
export const NOTE_OPEN_WAIT_MS = 2000;

/**
 * Back-to-back reads of the open note's path (no timer: a JS timer doesn't
 * run while the plugin's view is closed) until it is `path`, for up to
 * NOTE_OPEN_WAIT_MS. `what` starts the log line.
 */
export async function waitForNote(
  ctx: ProbeContext,
  path: string,
  what: string,
): Promise<boolean> {
  const t0 = ctx.now();
  let reads = 0;
  for (;;) {
    reads++;
    const r = await ctx.sdk.getCurrentFilePath();
    if (r.ok && r.value === path) {
      if (reads > 1) {
        ctx.log.info(
          TAG,
          `${what}: the note was reported open after ${
            ctx.now() - t0
          } ms (${reads} reads)`,
        );
      }
      return true;
    }
    if (ctx.now() - t0 >= NOTE_OPEN_WAIT_MS || reads >= 200) {
      ctx.log.info(
        TAG,
        `${what}: the note wasn't reported open after ${
          ctx.now() - t0
        } ms (${reads} reads)`,
      );
      return false;
    }
  }
}

const GAMES: readonly GameNoteName[] = [
  'Mini',
  'Midi',
  'Crossword',
  'Wordle',
  'Minute Cryptic',
];

/** How many days back a game note to open first is looked for. */
export const OPEN_FIRST_DAYS = 14;

/** "YYYY-MM-DD", `days` later (earlier when negative). */
export function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(
    t.getUTCDate(),
  )}`;
}

/** The newest game note of the last two weeks (to `date`), or null. */
export async function recentGameNote(
  ctx: ProbeContext,
  date: string,
): Promise<{path: string; game: GameNoteName; daysBack: number} | null> {
  const root = ctx.files.externalRoot;
  for (let back = 0; back <= OPEN_FIRST_DAYS; back++) {
    const day = shiftDate(date, -back);
    for (const game of GAMES) {
      for (const path of [
        gameNotePath(game, day, root),
        dayGameNotePath(game, day, root),
      ]) {
        if (await ctx.files.exists(path)) {
          return {path, game, daysBack: back};
        }
      }
    }
  }
  return null;
}

/**
 * Started from a PDF or the file manager, the Supernote makes no note (102:
 * none is open). So a recent game note is opened first (owner, build 1115:
 * "so that everything works from anywhere"). True once it is reported
 * open. The log names its game and how many days back, never a path.
 */
async function openGameNoteFirst(
  ctx: ProbeContext,
  date: string,
): Promise<boolean> {
  const found = await recentGameNote(ctx, date);
  if (!found) {
    ctx.log.info(TAG, 'no game note of the last two weeks to open first');
    return false;
  }
  await ctx.sdk.closePluginView();
  const opened = await ctx.sdk.openNote(found.path, 0);
  ctx.log.info(TAG, `opening a game note first: openNote ${describe(opened)}`, {
    game: found.game,
    daysBack: found.daysBack,
  });
  return opened.ok && (await waitForNote(ctx, found.path, 'open first'));
}

/**
 * Makes the game's note in its day's folder with `template` as its page.
 * Refused because no note is open (102: started from a PDF), it opens a
 * recent game note first and tries again. If that fails, it is made in the
 * old notes folder instead, and the log says why (a 102 there too means
 * "not from here": no note is open). Returns the note's path, or the text
 * for the dialog.
 */
export async function createGameNote(
  ctx: ProbeContext,
  k: GameNoteKey,
  template: string,
): Promise<{path: string} | {message: string}> {
  const root = ctx.files.externalRoot;
  const make = (notePath: string) =>
    ctx.sdk.createNote({notePath, template, mode: 0, isPortrait: true});
  const path = gameNotePath(k.game, k.date, root);
  let folderMade = true;
  try {
    await ctx.files.mkdir(gamesDir(k.date, root));
  } catch (e) {
    folderMade = false;
    ctx.log.warn(TAG, `day folder: ${e instanceof Error ? e.name : 'error'}`);
  }
  if (folderMade) {
    let created = await make(path);
    ctx.log.info(TAG, `createNote ${describe(created)}`, {
      where: shownFolder(path, root),
      game: k.game,
    });
    if (created.ok) {
      return {path};
    }
    if (created.code === 102 && (await openGameNoteFirst(ctx, k.date))) {
      created = await make(path);
      ctx.log.info(TAG, `createNote again ${describe(created)}`, {
        game: k.game,
      });
      if (created.ok) {
        return {path};
      }
    }
  }
  const old = oldGameNotePath(k.game, k.oldKey, root);
  await ctx.files.mkdir(noteDir(root));
  const again = await make(old);
  ctx.log.warn(TAG, `createNote in the old notes folder ${describe(again)}`, {
    game: k.game,
  });
  if (again.ok) {
    return {path: old};
  }
  return {
    message:
      again.code === 102
        ? MAKE_FROM_A_NOTE
        : `Couldn't create the note: ${describe(again)}`,
  };
}

/**
 * Shows text in a one-button dialog over the note and returns it. For what
 * a Play run says after it closed the Puzzles view (the menu's own result
 * line is no longer on screen, owner, build 1112), and for what a page
 * button says.
 *
 * Doesn't wait for OK. A dialog closed some other way may never answer,
 * and a run or tap still waiting on it held the page buttons: in build 1112
 * every tap on a new Mini was dropped, unlogged, for minutes after a
 * Wordle CHECK's result dialog.
 */
export async function sayOverNote(
  ctx: ProbeContext,
  text: string,
  success = false,
): Promise<string> {
  ctx.sdk.showDialog(text, success).catch(() => undefined);
  return text;
}

/** "Made "Mini"; open it from Document/Games/Daily Puzzles/<date>." */
export function openItYourself(path: string, root: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1).replace(/\.note$/, '');
  return `Made "${name}"; open it from ${shownFolder(path, root)}.`;
}
