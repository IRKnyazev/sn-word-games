/**
 * Where puzzles come from: the bundled sample, or an NYT Mini whose feed is
 * kept in the plugin's private folder (it holds the answers, so it never
 * leaves that folder and is never logged).
 */
import {buildGridPuzzle, type GridKind, type GridPuzzle} from '../model/grid';
import {privateDir} from '../nyt/feed';
import {nytPuzzleId, parseMiniFeed} from '../nyt/mini';
import {parseWordleFeed, type WordleDef} from '../nyt/wordle';
import type {ProbeContext} from '../probes/context';
import {PUZZLES} from './sample';
import {clearWordListCache} from './wordlist';

const NYT_ID = /^nyt-(?:(midi|daily)-)?(\d{4}-\d{2}-\d{2})$/;

export function nytId(date: string, kind: GridKind = 'mini'): string {
  return nytPuzzleId(date, kind);
}

/** The date and kind an NYT puzzle id names, or null. */
export function parseNytId(id: string): {date: string; kind: GridKind} | null {
  const m = NYT_ID.exec(id);
  return m
    ? {date: m[2], kind: m[1] === 'midi' || m[1] === 'daily' ? m[1] : 'mini'}
    : null;
}

export function feedFile(
  dir: string,
  date: string,
  kind: GridKind = 'mini',
): string {
  return `${dir}/nyt/${kind}-${date}.json`;
}

const latestFile = (dir: string, kind: GridKind) =>
  `${dir}/nyt/${kind === 'mini' ? 'latest' : `latest-${kind}`}.txt`;

const cache = new Map<string, GridPuzzle>();

/** For tests. */
export function clearPuzzleCache(): void {
  cache.clear();
  wordleCache.clear();
  clearWordListCache();
}

/** Keeps a feed privately. */
export async function saveFeed(
  ctx: ProbeContext,
  date: string,
  json: unknown,
  kind: GridKind = 'mini',
): Promise<boolean> {
  try {
    const dir = await privateDir(ctx);
    if (!dir) {
      return false;
    }
    await ctx.files.mkdir(`${dir}/nyt`);
    await ctx.files.writeUtf8(feedFile(dir, date, kind), JSON.stringify(json));
    cache.delete(nytId(date, kind));
    const latest = await latestKeptDate(ctx, kind);
    if (latest === null || date >= latest) {
      await ctx.files.writeUtf8(latestFile(dir, kind), date);
    }
    return true;
  } catch (e) {
    ctx.log.warn(
      'puzzles',
      `couldn't keep the feed: ${e instanceof Error ? e.name : 'error'}`,
    );
    return false;
  }
}

/** The date of the newest feed kept (for offline use), or null. */
export async function latestKeptDate(
  ctx: ProbeContext,
  kind: GridKind = 'mini',
): Promise<string | null> {
  try {
    const dir = await privateDir(ctx);
    const path = dir ? latestFile(dir, kind) : null;
    if (!path || !(await ctx.files.exists(path))) {
      return null;
    }
    const date = (await ctx.files.readUtf8(path)).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
  } catch {
    return null;
  }
}

/** The puzzle with this id, or null if it isn't available. */
export async function loadPuzzle(
  ctx: ProbeContext,
  id: string,
): Promise<GridPuzzle | null> {
  if (PUZZLES[id]) {
    return PUZZLES[id];
  }
  const named = parseNytId(id);
  if (!named) {
    return null;
  }
  const hit = cache.get(id);
  if (hit) {
    return hit;
  }
  const file = (dir: string) => feedFile(dir, named.date, named.kind);
  const dir = await privateDir(ctx);
  if (!dir || !(await ctx.files.exists(file(dir)))) {
    return null;
  }
  try {
    const json = JSON.parse(await ctx.files.readUtf8(file(dir)));
    const def = parseMiniFeed(json, named.kind);
    if (def.id !== id) {
      // Kept under the wrong date: never check a page against another day.
      ctx.log.warn('puzzles', `kept feed for ${id} is ${def.id}; not used`);
      return null;
    }
    const p = buildGridPuzzle(def);
    cache.set(id, p);
    return p;
  } catch (e) {
    // Error names and FeedError messages only: never feed content.
    ctx.log.warn(
      'puzzles',
      `couldn't read the kept feed for ${id}: ${
        e instanceof Error
          ? e.name === 'FeedError'
            ? e.message
            : e.name
          : 'error'
      }`,
    );
    return null;
  }
}

// ── Wordle (M3) ─────────────────────────────────────────────────────────

export function wordleFeedFile(dir: string, date: string): string {
  return `${dir}/nyt/wordle-${date}.json`;
}

const wordleCache = new Map<string, WordleDef>();

/**
 * Keeps today's Wordle feed privately. The first good copy for a date wins;
 * a kept copy that can't be read or is for another day is replaced (else a
 * damaged file would block that day's game).
 */
export async function keepWordleFeed(
  ctx: ProbeContext,
  date: string,
  json: unknown,
): Promise<boolean> {
  try {
    const dir = await privateDir(ctx);
    if (!dir) {
      return false;
    }
    const path = wordleFeedFile(dir, date);
    if (await ctx.files.exists(path)) {
      try {
        if (
          parseWordleFeed(JSON.parse(await ctx.files.readUtf8(path))).date ===
          date
        ) {
          return true;
        }
      } catch {
        // Unreadable: replaced below.
      }
      ctx.log.warn('puzzles', `replacing a damaged kept Wordle for ${date}`);
    }
    await ctx.files.mkdir(`${dir}/nyt`);
    await ctx.files.writeUtf8(path, JSON.stringify(json));
    return true;
  } catch (e) {
    ctx.log.warn(
      'puzzles',
      `couldn't keep the Wordle feed: ${e instanceof Error ? e.name : 'error'}`,
    );
    return false;
  }
}

/** The kept Wordle for a date, or null (never logs the answer). */
export async function loadWordle(
  ctx: ProbeContext,
  date: string,
): Promise<WordleDef | null> {
  const hit = wordleCache.get(date);
  if (hit) {
    return hit;
  }
  const dir = await privateDir(ctx);
  if (!dir || !(await ctx.files.exists(wordleFeedFile(dir, date)))) {
    return null;
  }
  try {
    const def = parseWordleFeed(
      JSON.parse(await ctx.files.readUtf8(wordleFeedFile(dir, date))),
    );
    if (def.date !== date) {
      ctx.log.warn(
        'puzzles',
        `kept Wordle for ${date} is ${def.date}; not used`,
      );
      return null;
    }
    wordleCache.set(date, def);
    return def;
  } catch (e) {
    ctx.log.warn(
      'puzzles',
      `couldn't read the kept Wordle for ${date}: ${
        e instanceof Error
          ? e.name === 'FeedError'
            ? e.message
            : e.name
          : 'error'
      }`,
    );
    return null;
  }
}
