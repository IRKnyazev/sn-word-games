/**
 * Today's Minute Cryptic, kept in the plugin's private folder (it holds the
 * answer and hints, so it never leaves that folder and is never logged).
 * The first good copy for a date wins. Only today's puzzle can be fetched
 * (the site's archive needs an account: DECISIONS 2026-12-05), so a kept
 * copy that an update cleared comes back only on its own day.
 */
import {privateDir} from '../nyt/feed';
import {FeedError} from '../nyt/mini';
import type {ProbeContext} from '../probes/context';
import {isGranted} from '../sdk/permissions';
import {localDate} from '../sdk/paths';
import {PERMISSION} from '../sdk/types';
import {fetchMcToday} from './feed';
import {parseMcFeed, type McPuzzle} from './puzzle';
import {zoneToSend} from './zone';

const TAG = 'mc';

export function mcFeedFile(dir: string, date: string): string {
  return `${dir}/mc/${date}.json`;
}

const cache = new Map<string, McPuzzle>();

/** For tests. */
export function clearMcCache(): void {
  cache.clear();
}

const why = (e: unknown) =>
  e instanceof FeedError ? e.message : e instanceof Error ? e.name : 'error';

/** Keeps a day's feed; a damaged or wrong-day kept copy is replaced. */
export async function keepMcFeed(
  ctx: ProbeContext,
  date: string,
  json: unknown,
): Promise<boolean> {
  try {
    const dir = await privateDir(ctx);
    if (!dir) {
      return false;
    }
    const path = mcFeedFile(dir, date);
    if (await ctx.files.exists(path)) {
      try {
        if (
          parseMcFeed(JSON.parse(await ctx.files.readUtf8(path))).date === date
        ) {
          return true;
        }
      } catch {
        // Unreadable: replaced below.
      }
      ctx.log.warn(TAG, `replacing a damaged kept puzzle for ${date}`);
    }
    await ctx.files.mkdir(`${dir}/mc`);
    await ctx.files.writeUtf8(path, JSON.stringify(json));
    cache.delete(date);
    return true;
  } catch (e) {
    ctx.log.warn(TAG, `couldn't keep the puzzle: ${why(e)}`);
    return false;
  }
}

/** The kept puzzle for a date, or null. */
export async function loadMc(
  ctx: ProbeContext,
  date: string,
): Promise<McPuzzle | null> {
  const hit = cache.get(date);
  if (hit) {
    return hit;
  }
  const dir = await privateDir(ctx);
  if (!dir || !(await ctx.files.exists(mcFeedFile(dir, date)))) {
    return null;
  }
  try {
    const p = parseMcFeed(
      JSON.parse(await ctx.files.readUtf8(mcFeedFile(dir, date))),
    );
    if (p.date !== date) {
      ctx.log.warn(TAG, `kept puzzle for ${date} is for ${p.date}; not used`);
      return null;
    }
    cache.set(date, p);
    return p;
  } catch (e) {
    ctx.log.warn(TAG, `kept puzzle for ${date} unreadable: ${why(e)}`);
    return null;
  }
}

/**
 * Fetches today's puzzle (by the clock's offset; M-C.0) and keeps it.
 * Returns it, or the reason for the dialog.
 */
export async function fetchAndKeepToday(
  ctx: ProbeContext,
): Promise<McPuzzle | string> {
  const now = ctx.date();
  const date = localDate(now);
  const perm = await ctx.sdk.hasPermission(PERMISSION.internet);
  if (perm.ok && !isGranted(perm.value)) {
    return 'Puzzles needs network access for this. Tap it again and allow access.';
  }
  const tz = zoneToSend(now);
  if (tz === null) {
    ctx.log.warn(TAG, 'no time zone to send');
    return "Couldn't tell this Supernote's time zone, which the site needs to pick today's puzzle.";
  }
  const got = await fetchMcToday(ctx, tz, 'today');
  if (got.json === null) {
    return got.status === null
      ? "Couldn't reach Minute Cryptic. Check Wi-Fi and try again."
      : `Couldn't get today's Minute Cryptic (${got.summary}).`;
  }
  let p: McPuzzle;
  try {
    p = parseMcFeed(got.json);
  } catch (e) {
    ctx.log.warn(TAG, `puzzle not playable: ${why(e)}`);
    return "Today's Minute Cryptic came in a shape this version doesn't know. Please send the log.";
  }
  if (p.date !== date) {
    ctx.log.warn(TAG, `asked for ${date}, got ${p.date}`);
    return "Minute Cryptic sent a different day's puzzle; try again later.";
  }
  if (!(await keepMcFeed(ctx, date, got.json))) {
    return "Couldn't keep today's puzzle in the plugin's folder.";
  }
  return (
    (await loadMc(ctx, date)) ??
    "Couldn't read today's puzzle back. Please send the log."
  );
}

/** A day's kept puzzle; today's is fetched again if an update cleared it. */
export async function loadOrRecoverMc(
  ctx: ProbeContext,
  date: string,
): Promise<McPuzzle | string> {
  const kept = await loadMc(ctx, date);
  if (kept) {
    return kept;
  }
  if (date !== localDate(ctx.date())) {
    return "This puzzle's kept copy is gone (an update clears the plugin's folder), and only today's puzzle can be downloaded.";
  }
  ctx.log.info(TAG, `kept puzzle for ${date} is gone; fetching it again`);
  return fetchAndKeepToday(ctx);
}
