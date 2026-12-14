/**
 * The NYT Wordle feed (`/svc/wordle/v2/YYYY-MM-DD.json`) → today's answer.
 * Expected fields (community notes; P8 logged the shape on the device):
 * `solution` (five letters), `print_date` (YYYY-MM-DD), `id`,
 * `days_since_launch`, `editor`. The answer is never logged; FeedError
 * messages never contain it.
 */
import {FeedError} from './mini';

export interface WordleDef {
  /** "wordle-YYYY-MM-DD" */
  id: string;
  date: string;
  answer: string;
  /** e.g. 1640, if given. */
  number: number | null;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export function parseWordleFeed(json: unknown): WordleDef {
  if (!isObject(json)) {
    throw new FeedError('shape', 'not an object');
  }
  const date = json.print_date;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new FeedError('shape', 'no print_date');
  }
  const solution = json.solution;
  if (typeof solution !== 'string' || !/^[A-Za-z]{5}$/.test(solution)) {
    throw new FeedError('shape', 'no five-letter solution');
  }
  const n = json.days_since_launch;
  return {
    id: `wordle-${date}`,
    date,
    answer: solution.toUpperCase(),
    number: typeof n === 'number' && Number.isInteger(n) ? n : null,
  };
}
