/** Where the plugin keeps things on the device. */

export const EXTERNAL_ROOT = '/storage/emulated/0';

export const FOLDER = 'SupernotePuzzles';

export function templateDir(root = EXTERNAL_ROOT): string {
  return `${root}/MyStyle/${FOLDER}`;
}

/** Where game notes were made before 2026-12-09 (still found and played). */
export function noteDir(root = EXTERNAL_ROOT): string {
  return `${root}/Note/${FOLDER}`;
}

/** The games a note can be (and its file name in a day's folder). */
export type GameNoteName =
  | 'Mini'
  | 'Midi'
  | 'Crossword'
  | 'Wordle'
  | 'Minute Cryptic';

const GAME_NAMES: readonly GameNoteName[] = [
  'Mini',
  'Midi',
  'Crossword',
  'Wordle',
  'Minute Cryptic',
];

/** Where every day's games folder is (Puzzles' "Open puzzles folder"). */
export function puzzlesDir(root = EXTERNAL_ROOT): string {
  return `${root}/Document/Games/Daily Puzzles`;
}

/**
 * A day's games, one folder per day (owner, 2026-12-08) under "Daily
 * Puzzles" (owner, 2026-12-09).
 */
export function gamesDir(date: string, root = EXTERNAL_ROOT): string {
  return `${puzzlesDir(root)}/${date}`;
}

/** Where a new game note goes: Document/Games/Daily Puzzles/<date>/<Game>.note. */
export function gameNotePath(
  game: GameNoteName,
  date: string,
  root = EXTERNAL_ROOT,
): string {
  return `${gamesDir(date, root)}/${game}.note`;
}

/**
 * Where the game's note was made on 2026-12-08 and 09 (builds 1099–1105):
 * Document/Games/<date>/<Game>.note. Still found and played.
 */
export function dayGameNotePath(
  game: GameNoteName,
  date: string,
  root = EXTERNAL_ROOT,
): string {
  return `${root}/Document/Games/${date}/${game}.note`;
}

/**
 * Where the same game's note was made before: Note/SupernotePuzzles/
 * "<Game> - <key>.note" (key: the date, or a Mini's or Midi's puzzle id).
 */
export function oldGameNotePath(
  game: GameNoteName,
  key: string,
  root = EXTERNAL_ROOT,
): string {
  return `${noteDir(root)}/${game} - ${key}.note`;
}

/** "Document/Games/Daily Puzzles/2026-12-08": a folder as the owner finds it. */
export function shownFolder(path: string, root = EXTERNAL_ROOT): string {
  const dir = path.slice(0, path.lastIndexOf('/'));
  return dir.startsWith(`${root}/`) ? dir.slice(root.length + 1) : dir;
}

const canonicalGame = (name: string): GameNoteName | null =>
  GAME_NAMES.find(g => g.toLowerCase() === name.toLowerCase()) ?? null;

/**
 * Which game a note is, from its path (any storage root): a day's folder,
 * in Daily Puzzles or straight under Games (`key` is the date), or the old
 * notes folder (`key` as in its name: a date, or a Mini's or Midi's puzzle
 * id).
 */
export function gameNoteOf(
  path: string | null | undefined,
): {game: GameNoteName; key: string; old: boolean} | null {
  const p = path ?? '';
  const day =
    /\/Document\/Games\/(?:Daily Puzzles\/)?(\d{4}-\d{2}-\d{2})\/(Mini|Midi|Crossword|Wordle|Minute Cryptic)\.note$/i.exec(
      p,
    );
  if (day) {
    const game = canonicalGame(day[2]);
    return game ? {game, key: day[1], old: false} : null;
  }
  const old =
    /\/Note\/SupernotePuzzles\/(Mini|Midi|Crossword|Wordle|Minute Cryptic) - ([A-Za-z0-9_-]+)\.note$/i.exec(
      p,
    );
  const game = old ? canonicalGame(old[1]) : null;
  if (!old || !game) {
    return null;
  }
  // Wordle and Minute Cryptic notes were always named by date.
  if (
    (game === 'Wordle' || game === 'Minute Cryptic') &&
    !/^\d{4}-\d{2}-\d{2}$/.test(old[2])
  ) {
    return null;
  }
  return {game, key: old[2], old: true};
}

/**
 * What kind of file is open, for the log: its extension only ("note",
 * "pdf", "epub"…), never its name or folder.
 */
export function fileKind(path: string | null | undefined): string {
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(path ?? '');
  return m ? m[1].toLowerCase() : 'none';
}

export function logDir(root = EXTERNAL_ROOT): string {
  return `${root}/Document/${FOLDER}`;
}

export function logFile(root = EXTERNAL_ROOT): string {
  return `${logDir(root)}/log.txt`;
}

/**
 * This session's whole log, written by "Write log now" under a new name each
 * time: a computer over USB can keep showing an old size for a file that is
 * rewritten in place (build 1099's log-latest.txt was cut mid-line).
 */
export function logSnapshotFile(at: Date, root = EXTERNAL_ROOT): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const day = `${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())}`;
  const time = `${p(at.getHours())}${p(at.getMinutes())}${p(at.getSeconds())}`;
  return `${logDir(root)}/log-session-${day}-${time}.txt`;
}

/** Earlier snapshots, deleted when a new one is written. */
export function isLogSnapshotName(name: string): boolean {
  return name === 'log-latest.txt' || /^log-session-[\d-]+\.txt$/.test(name);
}

export function templatePath(
  id: string,
  sha: string,
  root = EXTERNAL_ROOT,
): string {
  return `${templateDir(root)}/${id}-${sha}.png`;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Local date as YYYY-MM-DD (puzzle feeds are keyed by the solver's date). */
export function localDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Where the owner drops the NYT token file (shared storage, deleted on import). */
export function tokenDropPath(root = EXTERNAL_ROOT): string {
  return `${templateDir(root)}/nyt-s.txt`;
}
