/**
 * P8 (M2.0): how the NYT serves the Mini, measured on the device.
 *
 * Fetches today's Mini three ways (no token; the token as a `Cookie:
 * NYT-S=…`; as an `nyt-s` header; all with `X-Games-Auth-Bypass: true`, from
 * community notes) and logs each status, content type, size and time. The
 * first JSON answer is described by its shape only (keys, types, lengths,
 * kinds of text, never the text) and kept in the plugin's private folder so
 * M2.1 can be built against it. The token and the body are never logged.
 */
import {jsonShape} from '../nyt/shape';
import {hostOf, miniUrl, NYT_HOST, tokenStore} from '../nyt/feed';
import {importMessage} from '../nyt/token';
import {saveFeed} from '../puzzles/repository';
import {localDate} from '../sdk/paths';
import type {ProbeContext} from './context';

const TAG = 'P8';

export {hostOf, miniUrl, MINI_BASE, NYT_HOST} from '../nyt/feed';

export interface Variant {
  name: string;
  needsToken: boolean;
  headers(token: string | null): Record<string, string>;
}

export const VARIANTS: Variant[] = [
  {
    name: 'no token',
    needsToken: false,
    headers: () => ({'X-Games-Auth-Bypass': 'true'}),
  },
  {
    name: 'NYT-S cookie',
    needsToken: true,
    headers: t => ({'X-Games-Auth-Bypass': 'true', Cookie: `NYT-S=${t}`}),
  },
  {
    name: 'nyt-s header',
    needsToken: true,
    headers: t => ({'X-Games-Auth-Bypass': 'true', 'nyt-s': t ?? ''}),
  },
];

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

interface Attempt {
  variant: string;
  url: 'today' | 'by date';
  /** Set when the answer came from another host (redirect). */
  redirectedTo?: string;
  status: number | null;
  contentType: string | null;
  chars: number;
  ms: number;
  json: unknown;
  error?: string;
}

async function attempt(
  ctx: ProbeContext,
  variant: Variant,
  token: string | null,
  which: 'today' | 'by date',
  date: string,
): Promise<Attempt> {
  const t0 = ctx.now();
  const base = {variant: variant.name, url: which};
  const url = miniUrl(which === 'today' ? undefined : date);
  if (variant.needsToken && hostOf(url) !== NYT_HOST) {
    throw new Error('the token is only ever sent to www.nytimes.com');
  }
  try {
    const res = await ctx.fetch(url, 20000, variant.headers(token));
    const finalHost = hostOf(res.url ?? url);
    const redirectedTo =
      res.url !== undefined && finalHost !== NYT_HOST
        ? finalHost ?? 'not https'
        : undefined;
    const body = await res.text();
    let json: unknown = null;
    if (res.status === 200 && !redirectedTo) {
      try {
        json = JSON.parse(body);
      } catch {
        json = null;
      }
    }
    return {
      ...base,
      redirectedTo,
      status: res.status,
      contentType: res.contentType,
      chars: body.length,
      ms: ctx.now() - t0,
      json,
    };
  } catch (e) {
    // The message can't carry the token: it is only ever in the headers.
    return {
      ...base,
      status: null,
      contentType: null,
      chars: 0,
      ms: ctx.now() - t0,
      json: null,
      error: e instanceof Error ? e.name : 'error',
    };
  }
}

const describeAttempt = (a: Attempt) =>
  `${a.url} / ${a.variant}: ${
    a.status === null ? `failed (${a.error})` : `HTTP ${a.status}`
  }${a.redirectedTo ? ` from ${a.redirectedTo} (redirected)` : ''}${
    a.json !== null ? ', JSON' : ''
  }, ${a.chars} chars, ${a.ms} ms`;

/** P8: fetch today's Mini three ways and log the JSON's shape. */
export async function probeMiniFeed(ctx: ProbeContext): Promise<string> {
  const store = tokenStore(ctx);
  const token = await store.load();
  ctx.log.info(TAG, `token stored: ${token !== null}`);
  const date = localDate(ctx.date());
  const attempts: Attempt[] = [];
  let offSite: string | null = null;
  for (const v of VARIANTS) {
    if (v.needsToken && (!token || offSite)) {
      continue;
    }
    const a = await attempt(ctx, v, token, 'today', date);
    ctx.log.info(TAG, describeAttempt(a), {contentType: a.contentType});
    attempts.push(a);
    // A redirect off www.nytimes.com: never send the token after it.
    offSite ??= a.redirectedTo ?? null;
  }
  const best = attempts.find(a => a.json !== null) ?? null;
  const lines = attempts.map(describeAttempt);
  if (!token) {
    lines.push('No NYT token stored: only the no-token request was tried.');
  } else if (offSite) {
    lines.push(
      `The NYT redirected to ${offSite}, so the token wasn't sent anywhere.`,
    );
  }
  if (best) {
    const variant = VARIANTS.find(v => v.name === best.variant)!;
    const byDate = await attempt(ctx, variant, token, 'by date', date);
    ctx.log.info(TAG, describeAttempt(byDate));
    lines.push(describeAttempt(byDate));
    ctx.log.info(
      TAG,
      `shape of the ${best.variant} answer`,
      jsonShape(best.json),
    );
    lines.push(`Shape of the answer written to the log (${best.variant}).`);
    const saved = await saveFeed(ctx, date, best.json);
    lines.push(
      saved ? 'Kept privately for M2.1.' : "Couldn't keep it privately.",
    );
  } else {
    lines.push('No JSON puzzle came back.');
  }
  ctx.log.info(TAG, 'summary', lines);
  return lines.join('\n');
}
