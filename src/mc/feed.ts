/**
 * Getting today's Minute Cryptic (DECISIONS 2026-12-05): one GET, no login,
 * no cookies, no NYT headers. `tz` picks which day is "today". The URL
 * holds the zone, so it is never logged (fetchUrl logs a label only).
 */
import {fetchUrl, type Fetched} from '../nyt/feed';
import type {ProbeContext} from '../probes/context';

export const MC_HOST = 'www.minutecryptic.com';

/** Today's puzzle, for a time zone (or none, to see what the site does). */
export function mcTodayUrl(tz?: string): string {
  const base = `https://${MC_HOST}/api/daily_puzzle/today`;
  return tz === undefined ? base : `${base}?tz=${encodeURIComponent(tz)}`;
}

/** GETs today's puzzle. Never accepts an answer from another host. */
export function fetchMcToday(
  ctx: ProbeContext,
  tz: string | undefined,
  label: string,
): Promise<Fetched> {
  return fetchUrl(ctx, mcTodayUrl(tz), label, {headers: {}, tag: 'mc'});
}
