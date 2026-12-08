/**
 * Where game notes live (owner, 2026-12-08): one folder per day,
 * Document/Games/<date>/Mini.note, Midi.note, Wordle.note,
 * Minute Cryptic.note. Notes made before stay in Note/SupernotePuzzles and
 * are reopened and played there.
 */
import type {ProbeContext} from '../probes/context';
import {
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

/** The game's note if it was made already: in its day's folder, else the old one. */
export async function existingGameNote(
  ctx: ProbeContext,
  k: GameNoteKey,
): Promise<string | null> {
  const root = ctx.files.externalRoot;
  for (const path of [
    gameNotePath(k.game, k.date, root),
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
  "Couldn't make the game from here: the Supernote makes new notes only while a note is open. Open any note, then Puzzles → Play.";

/**
 * Makes the game's note in its day's folder with `template` as its page.
 * If that fails for any reason but "not from here" (102), it is made in the
 * old notes folder instead, and the log says why. Returns the note's path,
 * or the text for the dialog.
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
    const created = await make(path);
    ctx.log.info(TAG, `createNote ${describe(created)}`, {
      where: shownFolder(path, root),
      game: k.game,
    });
    if (created.ok) {
      return {path};
    }
    if (created.code === 102) {
      return {message: MAKE_FROM_A_NOTE};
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

/** "Made "Mini" in Document/Games/<date>; open it from there." */
export function openItYourself(path: string, root: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1).replace(/\.note$/, '');
  return `Made "${name}"; open it from ${shownFolder(path, root)}.`;
}
