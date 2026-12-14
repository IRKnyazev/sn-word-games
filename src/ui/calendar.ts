/**
 * The menu's calendar (owner, 2026-12-13: "a calendar should pop up where
 * the date is clicked, from which crosswords and Wordle can be played").
 * Dates are "YYYY-MM-DD" in the owner's time zone; weeks start on Sunday,
 * as the NYT's archive does.
 */

export interface Month {
  year: number;
  /** 1–12. */
  month: number;
}

/** The first month offered: the Mini began in August 2014. */
export const FIRST_MONTH: Month = {year: 2014, month: 8};

export const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const pad = (n: number) => String(n).padStart(2, '0');

export function monthOf(date: string): Month {
  const [year, month] = date.split('-').map(Number);
  return {year, month};
}

export function shiftMonth(m: Month, n: number): Month {
  const i = m.year * 12 + (m.month - 1) + n;
  return {year: Math.floor(i / 12), month: (i % 12) + 1};
}

/** Negative, zero or positive as `a` is before, the same as or after `b`. */
export function compareMonths(a: Month, b: Month): number {
  return a.year * 12 + a.month - (b.year * 12 + b.month);
}

export function monthTitle(m: Month): string {
  return `${MONTHS[m.month - 1]} ${m.year}`;
}

/** The month's weeks, Sunday first; days of other months are null. */
export function monthWeeks(m: Month): (string | null)[][] {
  const first = new Date(Date.UTC(m.year, m.month - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(m.year, m.month, 0)).getUTCDate();
  const cells: (string | null)[] = Array(first).fill(null);
  for (let d = 1; d <= days; d++) {
    cells.push(`${m.year}-${pad(m.month)}-${pad(d)}`);
  }
  while (cells.length % 7) {
    cells.push(null);
  }
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return weeks;
}

/** A day that can be picked: not after today. */
export function canPick(date: string, today: string): boolean {
  return date <= today;
}
