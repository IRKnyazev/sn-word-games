/**
 * When the NYT puts out a crossword. The Mini's Monday to Saturday puzzles
 * come out at 10 p.m. New York time the evening before, Sunday's at 6 p.m.
 * on Saturday (the NYT, as reported by Beebom and Bored Panda; checked
 * 2026-12-08). The Midi is taken to keep the same hours.
 *
 * Until then the puzzle's date answers 404, and the "current" puzzle is the
 * day before's (seen 2026-12-08 at 00:28 UTC: both answered so for the Mini
 * and the Midi). So east of New York, in the morning, today's isn't out
 * yet (in UTC+8, for example, it comes out at about 11:00).
 */

/** The n-th Sunday of a month (month 0-based), as a day of the month. */
function nthSunday(year: number, month0: number, n: number): number {
  const first = new Date(Date.UTC(year, month0, 1)).getUTCDay();
  return 1 + ((7 - first) % 7) + 7 * (n - 1);
}

/**
 * Whether New York keeps summer time on the evening of this day: from the
 * second Sunday of March to the first Sunday of November (both changes at
 * 2 a.m., so that March evening is summer time, that November one isn't).
 */
export function newYorkSummerTime(y: number, m: number, d: number): boolean {
  const t = Date.UTC(y, m - 1, d);
  return (
    t >= Date.UTC(y, 2, nthSunday(y, 2, 2)) &&
    t < Date.UTC(y, 10, nthSunday(y, 10, 1))
  );
}

/** When the crossword of `date` (YYYY-MM-DD) comes out (ms since 1970). */
export function crosswordReleaseUtc(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const sunday = new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0;
  const eve = new Date(Date.UTC(y, m - 1, d - 1));
  const ey = eve.getUTCFullYear();
  const em = eve.getUTCMonth() + 1;
  const ed = eve.getUTCDate();
  // New York is 4 hours behind UTC in summer, 5 in winter.
  const behind = newYorkSummerTime(ey, em, ed) ? 4 : 5;
  return Date.UTC(ey, em - 1, ed, (sunday ? 18 : 22) + behind);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** A moment as the device's clock shows it: "11:00". */
export function clockTime(ms: number): string {
  const t = new Date(ms);
  return `${pad(t.getHours())}:${pad(t.getMinutes())}`;
}
