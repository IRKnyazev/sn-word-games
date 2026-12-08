/**
 * Today's Minute Cryptic, from the site's JSON (shape: DECISIONS
 * 2026-12-07, M-C.0). Holds the answer and the hints, so it is kept only in
 * the plugin's folder and never logged; errors name a field, never a value.
 */
import {FeedError} from '../nyt/mini';

export interface McHint {
  text: string;
  /** What the hint is about ("definition", …), as the feed names it. */
  type: string;
  /** Highlighted parts: character ranges in `clue` (see hint.ts). */
  ranges: [number, number][];
}

export interface McPuzzle {
  /** "mc-YYYY-MM-DD". */
  id: string;
  date: string;
  /** The clue's parts joined with single spaces (what ranges count). */
  clue: string;
  /** The answer's word lengths: (6), (3,4)… */
  words: number[];
  /** A–Z only, upper case. */
  answer: string;
  /** Letter positions (from 0) in the order REVEAL gives them. */
  revealOrder: number[];
  /**
   * What the feed's order counted from (0 or 1), or null where it didn't
   * fit and the letters go left to right. Logged by REVEAL: no position.
   */
  revealOrderFrom: 0 | 1 | null;
  hints: McHint[];
  par: number | null;
  setter: string;
}

/** Longest answer the page lays out in one row. */
export const MC_MAX_LETTERS = 20;

const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

export function mcPuzzleId(date: string): string {
  return `mc-${date}`;
}

/** "(6)", "(3,4)". */
export function enumeration(words: readonly number[]): string {
  return `(${words.join(',')})`;
}

export function parseMcFeed(json: unknown): McPuzzle {
  if (!isObject(json)) {
    throw new FeedError('shape', 'not an object');
  }
  const date =
    typeof json.date === 'string' ? /^\d{4}-\d{2}-\d{2}/.exec(json.date) : null;
  if (!date) {
    throw new FeedError('shape', 'no date');
  }
  if (!Array.isArray(json.clue) || json.clue.length === 0) {
    throw new FeedError('shape', 'no clue');
  }
  const parts = json.clue.map(p =>
    isObject(p) && typeof p.text === 'string' ? p.text : null,
  );
  if (parts.some(p => p === null)) {
    throw new FeedError('shape', 'clue part without text');
  }
  const clue = (parts as string[]).join(' ');
  const answer =
    typeof json.answer === 'string'
      ? json.answer.replace(/[^A-Za-z]/g, '').toUpperCase()
      : '';
  if (answer.length === 0) {
    throw new FeedError('shape', 'no answer');
  }
  if (answer.length > MC_MAX_LETTERS) {
    throw new FeedError('size', `answer of ${answer.length} letters`);
  }
  const config = Array.isArray(json.config) ? json.config : [];
  const words =
    config.length > 0 &&
    config.every(n => Number.isInteger(n) && (n as number) > 0) &&
    (config as number[]).reduce((a, b) => a + b, 0) === answer.length
      ? (config as number[])
      : [answer.length];
  const order = Array.isArray(json.letterRevealOrder)
    ? json.letterRevealOrder
    : [];
  // The order's base isn't measured yet: from 0 or from 1, each must be
  // every position once.
  const orderFrom = ([0, 1] as const).find(
    base =>
      order.length === answer.length &&
      new Set(order).size === order.length &&
      order.every(
        n =>
          Number.isInteger(n) &&
          (n as number) >= base &&
          (n as number) < answer.length + base,
      ),
  );
  const revealOrder =
    orderFrom !== undefined
      ? (order as number[]).map(n => n - orderFrom)
      : [...answer].map((_, i) => i);
  const hints: McHint[] = (Array.isArray(json.hints) ? json.hints : [])
    .filter(isObject)
    .filter(h => typeof h.text === 'string' && h.text.trim() !== '')
    .map(h => ({
      text: (h.text as string).trim(),
      type: typeof h.type === 'string' ? h.type : '',
      ranges: (Array.isArray(h.highlighting) ? h.highlighting : []).flatMap(
        (r): [number, number][] =>
          Array.isArray(r) &&
          r.length === 2 &&
          Number.isInteger(r[0]) &&
          Number.isInteger(r[1]) &&
          r[0] >= 0 &&
          r[0] <= r[1] &&
          r[1] <= clue.length
            ? [[r[0], r[1]]]
            : [],
      ),
    }));
  return {
    id: mcPuzzleId(date[0]),
    date: date[0],
    clue,
    words,
    answer,
    revealOrder,
    revealOrderFrom: orderFrom ?? null,
    hints,
    par:
      typeof json.par === 'number' && Number.isFinite(json.par)
        ? json.par
        : null,
    setter: typeof json.setterName === 'string' ? json.setterName.trim() : '',
  };
}
