/**
 * Reading whole entries and judging squares (decisions of 2026-11-27 and
 * 2026-11-28, from the M0, M1 and M1.1 device results). Pure.
 *
 * The firmware recogniser reads a row of letters as a word, with word
 * context, and reads well. A Down entry comes back as a column of one-letter
 * lines ("S\nT\nt\nT"), so it has little context and reads about as badly
 * as a square read alone. So: Across readings outrank Down readings, which
 * outrank a square read on its own, and a reading of exactly the answer
 * letter counts for more than a reading of some other letter (a different
 * letter is very rarely read as exactly the answer).
 */

/**
 * Non-letter characters the recogniser returned for a handwritten capital in
 * M0. A letter reading is always taken at face value (case-insensitive); only
 * these non-letters are read as look-alikes, so a wrong letter is never
 * forgiven (M1 review: I and L both reading "1" must not pass).
 */
export const LOOKALIKES: Readonly<Record<string, readonly string[]>> = {
  B: ['8'],
  D: ['>'],
  G: ['6'],
  O: ['0'],
  S: ['5', '$'],
  V: ['✓', '√'],
  X: ['✗', '×', '/'],
  Y: ['1', '/'],
  Z: ['2'],
};

/** Unambiguous look-alikes shown as the letter they stand for. */
const DISPLAY: Readonly<Record<string, string>> = {
  '0': 'O',
  '2': 'Z',
  '5': 'S',
  '6': 'G',
  '8': 'B',
  $: 'S',
  '>': 'D',
  '✓': 'V',
  '√': 'V',
  '✗': 'X',
  '×': 'X',
};

const LOOKALIKE_CHARS = new Set(Object.values(LOOKALIKES).flat());

/**
 * Look-alikes that could be one of several letters (a "1" may be I, L or
 * Y). Never taken as a letter by themselves; only a word list may choose
 * between them (Wordle, 2026-12-10).
 */
export const UNCLEAR_LOOKALIKES: Readonly<Record<string, readonly string[]>> = {
  '1': ['I', 'L', 'Y'],
  '/': ['X', 'Y'],
};

/**
 * The letters a recognised character may stand for: itself (upper case), a
 * clear look-alike's letter, or each letter of an unclear one; else none.
 */
export function letterOptions(read: string | null | undefined): string[] {
  if (!read) {
    return [];
  }
  const ch = displayChar(read);
  if (isLetter(ch)) {
    return [ch.toUpperCase()];
  }
  return [...(UNCLEAR_LOOKALIKES[read] ?? [])];
}

export function isLetter(ch: string | undefined): ch is string {
  return !!ch && /^[a-z]$/i.test(ch);
}

/** Does a recognised character stand for `answer` (A–Z)? Letters must match exactly. */
export function matchesLetter(read: string, answer: string): boolean {
  if (!read) {
    return false;
  }
  const a = answer.toUpperCase();
  if (isLetter(read)) {
    return read.toUpperCase() === a;
  }
  return (LOOKALIKES[a] ?? []).includes(read);
}

/** How to show a recognised character: letters upper-cased, clear look-alikes mapped. */
export function displayChar(read: string): string {
  if (/^[a-z]$/i.test(read)) {
    return read.toUpperCase();
  }
  return DISPLAY[read] ?? read;
}

/**
 * The characters of a recognised string that could be letters: A–Z in either
 * case and known look-alikes. Spaces, line breaks and other punctuation
 * (e.g. a stray dot) are dropped.
 */
export function letterTokens(text: string | null | undefined): string[] {
  return [...(text ?? '')].filter(
    ch => isLetter(ch) || LOOKALIKE_CHARS.has(ch),
  );
}

/**
 * Stray marks the recogniser puts between letters ("GLO.VE" for GLOVE in
 * M0). They never stand for a square.
 */
const NOISE: ReadonlySet<string> = new Set([
  '.',
  ',',
  ':',
  ';',
  "'",
  '`',
  '"',
  '·',
  '\u200b', // zero-width space
  '\u200c',
  '\u200d',
  '\ufeff',
]);

/** Combining marks (accents written over the previous character). */
const isCombining = (ch: string) => {
  const c = ch.charCodeAt(0);
  return (c >= 0x0300 && c <= 0x036f) || (c >= 0x20d0 && c <= 0x20ff);
};

/**
 * Characters the recogniser returned for a letter it couldn't make out:
 * "-" for the E of ALIKE (M1), "#" for H (M0), "+" for A (M1.1). Any
 * visible character that isn't a letter, a look-alike or noise can hold a
 * square's place in an entry; it gives that square no reading.
 */
export function isPlaceholder(ch: string): boolean {
  return (
    !/\s/.test(ch) &&
    !isLetter(ch) &&
    !LOOKALIKE_CHARS.has(ch) &&
    !NOISE.has(ch) &&
    !isCombining(ch)
  );
}

/**
 * Splits an entry's reading over its squares: the tokens go, in order, to the
 * squares that have ink. Returns null when the counts differ (then each
 * square is read on its own). If the letters alone don't fit, placeholder
 * characters in `text` are tried as unreadable squares.
 */
export function mapEntryToCells(
  tokens: readonly string[],
  hasInk: readonly boolean[],
  text?: string | null,
): (string | null)[] | null {
  const filled = hasInk.filter(Boolean).length;
  if (filled === 0) {
    return null;
  }
  const spread = (ts: readonly (string | null)[]) => {
    let t = 0;
    return hasInk.map(ink => (ink ? ts[t++] : null));
  };
  if (tokens.length === filled) {
    return spread(tokens);
  }
  const withGaps = [...(text ?? '')]
    .filter(ch => isLetter(ch) || LOOKALIKE_CHARS.has(ch) || isPlaceholder(ch))
    .map(ch => (isPlaceholder(ch) ? null : ch));
  return text && withGaps.length === filled ? spread(withGaps) : null;
}

/**
 * The shape of a reading with the letters hidden, for logs: capitals become
 * "A", small letters "a" (any alphabet), look-alikes "~", other digits "9";
 * anything else is kept. Shows why an entry didn't map without showing what
 * was written.
 */
export function maskReading(text: string | null | undefined): string {
  return [...(text ?? '')]
    .map(ch => {
      if (LOOKALIKE_CHARS.has(ch)) {
        return '~';
      }
      const upper = ch.toUpperCase();
      const lower = ch.toLowerCase();
      if (upper !== lower) {
        // A cased letter in any alphabet (É, Cyrillic Т, ...).
        return ch === upper ? 'A' : 'a';
      }
      return /[0-9]/.test(ch) ? '9' : ch;
    })
    .join('');
}

export type CellStatus = 'right' | 'wrong' | 'empty' | 'unread';

export interface CellReadings {
  hasInk: boolean;
  across?: string;
  down?: string;
  single?: string;
  /**
   * The letter was printed when the grid was solved: it counts as the
   * answer (`across`) and isn't read or shown to confirm.
   */
  printed?: boolean;
}

export interface CellVerdict {
  status: CellStatus;
  /** What the plugin read, as shown to the owner ('' if nothing). */
  read: string;
}

const letterOf = (ch: string | undefined): string | undefined =>
  isLetter(ch) ? ch.toUpperCase() : undefined;

/**
 * Judges one square from its readings (Across > Down > the square alone):
 *
 * - Letters are taken literally (case-insensitive).
 * - An Across letter decides. If it isn't the answer but Down reads the
 *   answer, the square read alone breaks the tie: the answer → right,
 *   Across's letter → wrong, anything else → unread.
 * - With no Across letter, a Down letter decides if it is the answer;
 *   otherwise the square read alone can still find the answer (M1.1: A read
 *   as "t" in a column, Down has no word context). If not, it is wrong.
 * - With no word letter, a single letter reading decides.
 * - Only when no letter was read at all is a non-letter look-alike of the
 *   answer (0 for O, 2 for Z, ...) forgiven.
 * - `read` is what the ink was read as, never the answer itself (unless the
 *   ink was read as exactly that letter).
 */
export function judgeCell(r: CellReadings, answer: string): CellVerdict {
  if (!r.hasInk) {
    return {status: 'empty', read: ''};
  }
  const a = answer.toUpperCase();
  const right = (read: string): CellVerdict => ({status: 'right', read});
  const wrong = (read: string): CellVerdict => ({status: 'wrong', read});
  const across = letterOf(r.across);
  const down = letterOf(r.down);
  const single = letterOf(r.single);
  if (across) {
    if (across === a) {
      return right(across);
    }
    if (down === a) {
      return single === a
        ? right(single)
        : single === across
        ? wrong(across)
        : {status: 'unread', read: ''};
    }
    return wrong(across);
  }
  if (down) {
    if (down === a) {
      return right(down);
    }
    return single === a ? right(single) : wrong(down);
  }
  if (single) {
    return single === a ? right(single) : wrong(single);
  }
  const candidates = [r.across, r.down, r.single].filter(
    (c): c is string => !!c,
  );
  if (candidates.length === 0) {
    return {status: 'unread', read: ''};
  }
  const lookalike = candidates.find(c => matchesLetter(c, a));
  if (lookalike) {
    return right(displayChar(lookalike));
  }
  return wrong(displayChar(candidates[0]));
}

/**
 * Whether the Across reading alone decides the square: a letter that is the
 * answer is right whatever Down or the square alone would read (judgeCell),
 * so CHECK doesn't read a Down entry whose squares are all like this.
 */
export function acrossDecides(r: CellReadings, answer: string): boolean {
  return !r.hasInk || letterOf(r.across) === answer.toUpperCase();
}

/**
 * Whether reading the square on its own could change its verdict (each read
 * costs ~0.4 s, so only these squares are read alone).
 */
export function needsSingle(r: CellReadings, answer: string): boolean {
  if (!r.hasInk) {
    return false;
  }
  const a = answer.toUpperCase();
  const across = letterOf(r.across);
  const down = letterOf(r.down);
  if (across) {
    return across !== a && down === a;
  }
  if (down) {
    return down !== a;
  }
  // No word letter: a single letter reading would decide (letters outrank
  // look-alikes), so it is always worth reading.
  return true;
}

/**
 * The letter to show the owner for a square before anything is judged:
 * the first letter read (Across, then Down, then the square alone, the
 * order CHECK prefers), else a non-letter as displayed, '?' when nothing
 * was read, '·' when the square is empty. Never uses the answer.
 */
export function shownLetter(r: CellReadings | undefined): string {
  if (!r || !r.hasInk) {
    return '·';
  }
  const all = [r.across, r.down, r.single];
  const letter = all.find(c => isLetter(c));
  if (letter) {
    return letter.toUpperCase();
  }
  const other = all.find(c => !!c);
  return other ? displayChar(other) : '?';
}
