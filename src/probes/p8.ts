/**
 * P8 (M2.0): how the NYT serves the Mini, measured on the device.
 *
 * Fetches today's Mini, and by date, without the token (`X-Games-Auth-Bypass:
 * true`) and logs each status, content type, size and time. The first JSON
 * answer is described by its shape only (keys, types, lengths, kinds of
 * text, never the text). Nothing is kept: Today's Mini keeps its own feed.
 *
 * The token is never sent (M2.1 review: React Native follows redirects and
 * would re-send it to another host). The first device run (build 1037)
 * showed the token isn't needed: 200 with or without it.
 */
import {fetchJson, fetchUrl, tokenStore, wordleUrl} from '../nyt/feed';
import {jsonShape} from '../nyt/shape';
import {importMessage} from '../nyt/token';
import {localDate} from '../sdk/paths';
import type {ProbeContext} from './context';

const TAG = 'P8';

export {hostOf, miniUrl, MINI_BASE, NYT_HOST} from '../nyt/feed';

export async function importToken(ctx: ProbeContext): Promise<string> {
  const r = await tokenStore(ctx).importFromDrop();
  ctx.log.info(TAG, `token import: ${r.status}`);
  return importMessage(r);
}

export async function forgetToken(ctx: ProbeContext): Promise<string> {
  const had = await tokenStore(ctx).forget();
  ctx.log.info(TAG, `token forgotten: ${had}`);
  return had ? 'NYT token deleted.' : 'There was no NYT token stored.';
}

/** P8: fetch today's Mini (and by date) and log the JSON's shape. */
export async function probeMiniFeed(ctx: ProbeContext): Promise<string> {
  const date = localDate(ctx.date());
  const today = await fetchJson(ctx, undefined);
  const byDate = await fetchJson(ctx, date);
  const lines = [`today: ${today.summary}`, `by date: ${byDate.summary}`];
  const json = today.json ?? byDate.json;
  if (json !== null) {
    ctx.log.info(TAG, 'shape of the answer', jsonShape(json));
    lines.push('Shape of the answer written to the log.');
  } else {
    lines.push('No JSON puzzle came back.');
  }
  ctx.log.info(TAG, 'summary', lines);
  return lines.join('\n');
}

/** P8 for M3: today's Wordle feed, shape only (it holds the answer). */
export async function probeWordleFeed(ctx: ProbeContext): Promise<string> {
  const date = localDate(ctx.date());
  const got = await fetchUrl(ctx, wordleUrl(date), `wordle ${date}`);
  const lines = [`wordle ${date}: ${got.summary}`];
  if (got.json !== null) {
    ctx.log.info(TAG, 'shape of the Wordle answer', jsonShape(got.json));
    lines.push('Shape of the answer written to the log.');
  } else {
    lines.push('No JSON came back.');
  }
  ctx.log.info(TAG, 'wordle summary', lines);
  return lines.join('\n');
}
