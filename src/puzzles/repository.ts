/**
 * Where puzzles come from: the bundled sample, or an NYT Mini whose feed is
 * kept in the plugin's private folder (it holds the answers, so it never
 * leaves that folder and is never logged).
 */
import {buildGridPuzzle, type GridPuzzle} from '../model/grid';
import {privateDir} from '../nyt/feed';
import {parseMiniFeed} from '../nyt/mini';
import type {ProbeContext} from '../probes/context';
import {PUZZLES} from './sample';

const NYT_ID = /^nyt-(\d{4}-\d{2}-\d{2})$/;

export function nytId(date: string): string {
  return `nyt-${date}`;
}

export function feedFile(dir: string, date: string): string {
  return `${dir}/nyt/mini-${date}.json`;
}

const cache = new Map<string, GridPuzzle>();

/** For tests. */
export function clearPuzzleCache(): void {
  cache.clear();
}

/** Keeps a feed privately. */
export async function saveFeed(
  ctx: ProbeContext,
  date: string,
  json: unknown,
): Promise<boolean> {
  try {
    const dir = await privateDir(ctx);
    if (!dir) {
      return false;
    }
    await ctx.files.mkdir(`${dir}/nyt`);
    await ctx.files.writeUtf8(feedFile(dir, date), JSON.stringify(json));
    cache.delete(nytId(date));
    const latest = await latestKeptDate(ctx);
    if (latest === null || date >= latest) {
      await ctx.files.writeUtf8(`${dir}/nyt/latest.txt`, date);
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
): Promise<string | null> {
  try {
    const dir = await privateDir(ctx);
    const path = dir ? `${dir}/nyt/latest.txt` : null;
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
  const m = NYT_ID.exec(id);
  if (!m) {
    return null;
  }
  const hit = cache.get(id);
  if (hit) {
    return hit;
  }
  const dir = await privateDir(ctx);
  if (!dir || !(await ctx.files.exists(feedFile(dir, m[1])))) {
    return null;
  }
  try {
    const json = JSON.parse(await ctx.files.readUtf8(feedFile(dir, m[1])));
    const def = parseMiniFeed(json);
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
