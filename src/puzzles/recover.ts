/**
 * Getting a puzzle's feed again when the kept copy is gone.
 *
 * Installing a new build empties the plugin's private folder (M3.2 device
 * log: build 1052 found neither today's Mini nor today's Wordle that 1042
 * and 1049 had kept). A note made before still names its puzzle by date, so
 * CHECK and REVEAL fetch that date's feed again (both feeds can be fetched
 * by date, without the token), keep it, and carry on. Nothing about the
 * puzzle is logged.
 */
import {buildGridPuzzle, type GridPuzzle} from '../model/grid';
import {fetchMiniFeed, fetchUrl, wordleUrl} from '../nyt/feed';
import {FeedError, parseMiniFeed} from '../nyt/mini';
import {parseWordleFeed, type WordleDef} from '../nyt/wordle';
import type {ProbeContext} from '../probes/context';
import {keepWordleFeed, loadPuzzle, loadWordle, saveFeed} from './repository';

const TAG = 'puzzles';

const AGAIN =
  "This puzzle's saved copy is gone (cleared when the plugin was updated)";

const why = (e: unknown) =>
  e instanceof FeedError ? e.message : e instanceof Error ? e.name : 'error';

/** The kept Mini for an NYT id, fetched again by date if it's gone. */
export async function loadOrRecoverMini(
  ctx: ProbeContext,
  id: string,
): Promise<GridPuzzle | string | null> {
  const kept = await loadPuzzle(ctx, id);
  if (kept) {
    return kept;
  }
  const m = /^nyt-(\d{4}-\d{2}-\d{2})$/.exec(id);
  if (!m) {
    return null;
  }
  const date = m[1];
  ctx.log.info(TAG, `kept Mini ${id} is gone; fetching it again`);
  const got = await fetchMiniFeed(ctx, date);
  if (!got.ok) {
    return `${AGAIN}, and it couldn't be downloaded again: ${got.message}`;
  }
  try {
    if (buildGridPuzzle(parseMiniFeed(got.json)).id !== id) {
      ctx.log.warn(TAG, `asked for ${id}, got another day`);
      return `${AGAIN}, and the NYT sent another day's Mini.`;
    }
  } catch (e) {
    ctx.log.warn(TAG, `fetched Mini not playable: ${why(e)}`);
    return `${AGAIN}, and the copy downloaded again couldn't be read.`;
  }
  if (!(await saveFeed(ctx, date, got.json))) {
    return `${AGAIN}, and it couldn't be kept again.`;
  }
  return loadPuzzle(ctx, id);
}

/** The kept Wordle for a date, fetched again if it's gone. */
export async function loadOrRecoverWordle(
  ctx: ProbeContext,
  date: string,
): Promise<WordleDef | string> {
  const kept = await loadWordle(ctx, date);
  if (kept) {
    return kept;
  }
  ctx.log.info(TAG, `kept Wordle for ${date} is gone; fetching it again`);
  const got = await fetchUrl(ctx, wordleUrl(date), `wordle ${date}`);
  if (got.json === null) {
    return `${AGAIN}, and it couldn't be downloaded again (${
      got.status === null ? 'check Wi-Fi' : got.summary
    }). Try again.`;
  }
  try {
    if (parseWordleFeed(got.json).date !== date) {
      ctx.log.warn(TAG, `asked for Wordle ${date}, got another day`);
      return `${AGAIN}, and the NYT sent another day's Wordle.`;
    }
  } catch (e) {
    ctx.log.warn(TAG, `fetched Wordle not playable: ${why(e)}`);
    return `${AGAIN}, and the copy downloaded again couldn't be read.`;
  }
  if (!(await keepWordleFeed(ctx, date, got.json))) {
    return `${AGAIN}, and it couldn't be kept again.`;
  }
  return (
    (await loadWordle(ctx, date)) ?? `${AGAIN}, and it couldn't be read back.`
  );
}
