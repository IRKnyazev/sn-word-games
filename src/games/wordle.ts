/**
 * Wordle rules (M3). Pure.
 *
 * A guess is scored against the answer the usual way: letters in the right
 * spot first; then, left to right, a letter that is in the answer elsewhere
 * counts as "present" only while the answer still has unmatched copies of
 * it (so repeated letters aren't over-counted).
 */

export type LetterScore = 'correct' | 'present' | 'absent';

export const WORD_LENGTH = 5;
export const MAX_GUESSES = 6;

export function scoreGuess(guess: string, answer: string): LetterScore[] {
  const g = guess.toUpperCase();
  const a = answer.toUpperCase();
  if (g.length !== a.length) {
    throw new Error('guess and answer differ in length');
  }
  const out: LetterScore[] = Array(g.length).fill('absent');
  const left = new Map<string, number>();
  for (let i = 0; i < a.length; i++) {
    if (g[i] === a[i]) {
      out[i] = 'correct';
    } else {
      left.set(a[i], (left.get(a[i]) ?? 0) + 1);
    }
  }
  for (let i = 0; i < g.length; i++) {
    const n = left.get(g[i]) ?? 0;
    if (out[i] !== 'correct' && n > 0) {
      out[i] = 'present';
      left.set(g[i], n - 1);
    }
  }
  return out;
}

/** What CHECK read for one row. */
export type RowReading =
  | {kind: 'empty'}
  /** Some squares written but not all, or not all could be read. */
  | {kind: 'incomplete'; read: string}
  | {kind: 'word'; word: string};

export interface WordleRow {
  index: number;
  reading: RowReading;
  /** Only for a complete word. */
  scores?: LetterScore[];
  /** A word the game's word list doesn't have: not scored. */
  notInList?: boolean;
  /** Hard mode: the rule this guess breaks (not scored). */
  hardMode?: string;
}

const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th'];

/**
 * Hard mode, as on the web game: a guess must use what the guess before it
 * showed. A letter in the right place stays there ("2nd letter must be
 * R"), and every letter shown in the word is used at least as many times
 * ("Guess must contain E"). Letters not in the word may be used again.
 * Returns the first rule broken (the web game's words), or null.
 */
export function hardModeProblem(
  guess: string,
  previous: string,
  scores: readonly LetterScore[],
): string | null {
  const g = guess.toUpperCase();
  const p = previous.toUpperCase();
  for (let i = 0; i < p.length; i++) {
    if (scores[i] === 'correct' && g[i] !== p[i]) {
      return `${ORDINALS[i] ?? `${i + 1}th`} letter must be ${p[i]}`;
    }
  }
  const need = new Map<string, number>();
  for (let i = 0; i < p.length; i++) {
    if (scores[i] === 'correct' || scores[i] === 'present') {
      need.set(p[i], (need.get(p[i]) ?? 0) + 1);
    }
  }
  for (const [letter, n] of need) {
    if ([...g].filter(x => x === letter).length < n) {
      return `Guess must contain ${letter}`;
    }
  }
  return null;
}

/**
 * The one word in the list among every way of taking a letter from each
 * square's choices (the letters its readings may stand for), or null when
 * the list has none of them, or more than one. Only letters the recogniser
 * actually read are tried, never the answer. `matches` counts the words
 * found, stopping at 2.
 */
export function settleWithList(
  choices: readonly (readonly string[])[],
  inList: (word: string) => boolean,
  cap = 1024,
): {word: string | null; matches: number} {
  const sets = choices.map(c => [...new Set(c.map(l => l.toUpperCase()))]);
  const ways = sets.reduce((n, s) => n * s.length, 1);
  if (sets.length === 0 || ways === 0 || ways > cap) {
    return {word: null, matches: 0};
  }
  let found: string | null = null;
  let matches = 0;
  const walk = (i: number, prefix: string): boolean => {
    if (i === sets.length) {
      if (inList(prefix)) {
        found = prefix;
        matches++;
      }
      return matches >= 2;
    }
    return sets[i].some(l => walk(i + 1, prefix + l));
  };
  walk(0, '');
  return {word: matches === 1 ? found : null, matches};
}

export interface JudgeOptions {
  /**
   * Whether the game takes a word as a guess (the NYT's word list). The
   * answer is always taken, as the web game does. Without it every word is.
   */
  accepts?: (word: string, row: number) => boolean;
  /**
   * Whether hard mode holds for a row: then a guess that doesn't use what
   * the scored guess before it showed isn't scored (hardModeProblem).
   */
  hard?: (row: number) => boolean;
}

export interface WordleResult {
  at: number;
  rows: WordleRow[];
  /** Index of the row that matched the answer, or null. */
  solvedAt: number | null;
  /** Rows after the solving row are ignored (not scored). */
  ignored: number[];
}

export function judgeWordle(
  readings: readonly RowReading[],
  answer: string,
  at: number,
  opts: JudgeOptions = {},
): WordleResult {
  const rows: WordleRow[] = [];
  const ignored: number[] = [];
  let solvedAt: number | null = null;
  const hardProblem = (index: number, word: string): string | null => {
    if (!opts.hard?.(index)) {
      return null;
    }
    const before = [...rows].reverse().find(r => r.scores);
    return before?.scores && before.reading.kind === 'word'
      ? hardModeProblem(word, before.reading.word, before.scores)
      : null;
  };
  readings.forEach((reading, index) => {
    if (solvedAt !== null) {
      if (reading.kind !== 'empty') {
        ignored.push(index);
      }
      rows.push({index, reading});
      return;
    }
    if (
      reading.kind === 'word' &&
      reading.word.toUpperCase() !== answer.toUpperCase() &&
      opts.accepts &&
      !opts.accepts(reading.word, index)
    ) {
      // As the web game's "Not in word list": no guess used, nothing shaded.
      rows.push({index, reading, notInList: true});
    } else if (reading.kind === 'word') {
      // Hard mode: as the web game's message, no guess used.
      const problem = hardProblem(index, reading.word);
      if (problem !== null) {
        rows.push({index, reading, hardMode: problem});
        return;
      }
      const scores = scoreGuess(reading.word, answer);
      rows.push({index, reading, scores});
      if (scores.every(s => s === 'correct')) {
        solvedAt = index;
      }
    } else {
      rows.push({index, reading});
    }
  });
  return {at, rows, solvedAt, ignored};
}

/**
 * The dialog after CHECK: what was read. The answer only once the sixth
 * guess missed it (owner, build 1115: no REVEAL; the word shows when the
 * guesses run out). `waiting`: written rows left for later CHECKs (one
 * guess per CHECK, owner, build 1115).
 */
export function wordleSummary(
  r: WordleResult,
  answer?: string,
  waiting: readonly number[] = [],
): string {
  const lines: string[] = [];
  if (r.solvedAt !== null) {
    const guesses = r.rows.filter(
      row => row.scores && row.index <= (r.solvedAt as number),
    ).length;
    lines.push(`Solved in ${guesses}!`);
  }
  for (const row of r.rows) {
    const n = row.index + 1;
    if (row.reading.kind === 'incomplete') {
      lines.push(
        `Row ${n}: read "${row.reading.read}", not five letters. Fix it and CHECK again.`,
      );
    } else if (row.notInList && row.reading.kind === 'word') {
      lines.push(
        `Row ${n} was read as ${row.reading.word}, which isn't in the NYT's word list, so it wasn't counted (no guess used). If you wrote another word, it was misread: erase it all and write it again, one clear capital in each square.`,
      );
    } else if (row.hardMode && row.reading.kind === 'word') {
      lines.push(
        `Row ${n} (${row.reading.word}): hard mode. ${row.hardMode}. It wasn't counted (no guess used): erase it and write another.`,
      );
    }
  }
  if (r.ignored.length > 0) {
    lines.push(
      `Rows after the solving row aren't scored (${r.ignored
        .map(i => i + 1)
        .join(', ')}).`,
    );
  }
  const scored = r.rows.filter(row => row.scores);
  if (r.solvedAt === null) {
    if (scored.length >= MAX_GUESSES) {
      lines.push(
        answer
          ? `Out of guesses. The word was ${answer.toUpperCase()}.`
          : 'Out of guesses.',
      );
    } else if (
      scored.length === 0 &&
      lines.length === 0 &&
      waiting.length === 0
    ) {
      lines.push(
        'Nothing written yet: write a five-letter guess in the first row.',
      );
    } else {
      const last = scored[scored.length - 1];
      if (last?.reading.kind === 'word') {
        lines.unshift(`Read: ${last.reading.word}.`);
      }
    }
    if (waiting.length > 0 && scored.length < MAX_GUESSES) {
      const rows = waiting.map(i => i + 1);
      lines.push(
        `One guess per CHECK: ${
          rows.length === 1
            ? `row ${rows[0]} waits`
            : `rows ${rows.join(', ')} wait`
        }. Tap CHECK again for the next.`,
      );
    }
  }
  return lines.join('\n');
}

/**
 * Each tried letter's best result over the scored rows, for the keyboard:
 * correct beats present beats absent. Letters not tried are left out.
 */
export function keyStates(r: WordleResult): Record<string, LetterScore> {
  const rank: Record<LetterScore, number> = {absent: 0, present: 1, correct: 2};
  const out: Record<string, LetterScore> = {};
  for (const row of r.rows) {
    if (!row.scores || row.reading.kind !== 'word') {
      continue;
    }
    const word = row.reading.word;
    row.scores.forEach((s, i) => {
      const letter = word[i];
      const was = out[letter];
      if (was === undefined || rank[s] > rank[was]) {
        out[letter] = s;
      }
    });
  }
  return out;
}
