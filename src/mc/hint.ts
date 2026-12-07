/**
 * The HINT prompt (owner's choice, M-C.0): the next hint in the firmware
 * dialog, with the clue's highlighted parts in bold (Unicode sans-serif
 * bold letters and digits; the Manta's dialog shows them).
 *
 * A hint's ranges count characters of the clue's parts joined with spaces
 * (M-C.0). Whether a range's end is the last character or the one after is
 * not known yet, so each hint picks the reading whose ends fall at the end
 * of a word, and the log counts how often each did (yes/no counts only).
 */
import {enumeration, type McPuzzle} from './puzzle';

/** Each letter and digit in Unicode's sans-serif bold (others unchanged). */
export function sansBold(s: string): string {
  return [...s]
    .map(ch => {
      const c = ch.charCodeAt(0);
      if (c >= 65 && c <= 90) {
        return String.fromCodePoint(0x1d5d4 + c - 65);
      }
      if (c >= 97 && c <= 122) {
        return String.fromCodePoint(0x1d5ee + c - 97);
      }
      if (c >= 48 && c <= 57) {
        return String.fromCodePoint(0x1d7ec + c - 48);
      }
      return ch;
    })
    .join('');
}

export type EndMode = 'exclusive' | 'inclusive';

const isWordChar = (ch: string | undefined) =>
  ch !== undefined && /[A-Za-z0-9'’-]/.test(ch);

/**
 * How many ranges end at the end of a word, read each way: `exclusive`
 * (the end is the character after) or `inclusive` (the last character).
 */
export function endFits(
  clue: string,
  ranges: readonly [number, number][],
): Record<EndMode, number> {
  const out = {exclusive: 0, inclusive: 0};
  for (const [, e] of ranges) {
    if (e > 0 && isWordChar(clue[e - 1]) && !isWordChar(clue[e])) {
      out.exclusive++;
    }
    if (isWordChar(clue[e]) && !isWordChar(clue[e + 1])) {
      out.inclusive++;
    }
  }
  return out;
}

/** The reading whose ends fall at word ends more often (exclusive on a tie). */
export function endMode(
  clue: string,
  ranges: readonly [number, number][],
): EndMode {
  const f = endFits(clue, ranges);
  return f.inclusive > f.exclusive ? 'inclusive' : 'exclusive';
}

/** The clue with the ranges' characters in bold. */
export function markClue(
  clue: string,
  ranges: readonly [number, number][],
  mode: EndMode = endMode(clue, ranges),
): string {
  const bold = new Array<boolean>(clue.length).fill(false);
  for (const [s, e] of ranges) {
    const end = Math.min(clue.length, mode === 'inclusive' ? e + 1 : e);
    for (let i = Math.max(0, s); i < end; i++) {
      bold[i] = true;
    }
  }
  return [...clue].map((ch, i) => (bold[i] ? sansBold(ch) : ch)).join('');
}

const capitalised = (s: string) =>
  s ? s.charAt(0).toUpperCase() + s.slice(1) : s;

/**
 * The dialog for hint `n` (1-based): which hint, the clue with its parts in
 * bold, and the hint's text. A hint chosen by its button is named by its
 * type ("Definition hint"); one given in turn, by its number.
 */
export function hintPrompt(
  p: McPuzzle,
  n: number,
  opts: {chosen?: boolean} = {},
): string {
  const h = p.hints[n - 1];
  const head = opts.chosen
    ? h.type
      ? `${capitalised(h.type)} hint`
      : `Hint ${n}`
    : `Hint ${n} of ${p.hints.length}${
        h.type ? ` · ${capitalised(h.type)}` : ''
      }`;
  return [
    head,
    '',
    `${markClue(p.clue, h.ranges)} ${enumeration(p.words)}`,
    '',
    h.text,
  ].join('\n');
}
