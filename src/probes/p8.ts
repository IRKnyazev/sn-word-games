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
import {fileTokenStore, importMessage, type TokenStore} from '../nyt/token';
import {localDate} from '../sdk/paths';
import type {ProbeContext} from './context';

const TAG = 'P8';

export const MINI_BASE = 'https://www.nytimes.com/svc/crosswords/v6/puzzle';

export function miniUrl(date?: string): string {
  return date ? `${MINI_BASE}/mini/${date}.json` : `${MINI_BASE}/mini.json`;
}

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

/** The token store, in the plugin's private folder. */
export function tokenStore(ctx: ProbeContext): TokenStore {
  return fileTokenStore(ctx.files, async () => {
    const r = await ctx.sdk.getPluginDirPath();
    return r.ok ? r.value ?? null : null;
  });
}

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
  try {
    const res = await ctx.fetch(
      miniUrl(which === 'today' ? undefined : date),
      20000,
      variant.headers(token),
    );
    const body = await res.text();
    let json: unknown = null;
    if (res.status === 200) {
      try {
        json = JSON.parse(body);
      } catch {
        json = null;
      }
    }
    return {
      ...base,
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
  }${a.json !== null ? ', JSON' : ''}, ${a.chars} chars, ${a.ms} ms`;

/** P8: fetch today's Mini three ways and log the JSON's shape. */
export async function probeMiniFeed(ctx: ProbeContext): Promise<string> {
  const store = tokenStore(ctx);
  const token = await store.load();
  ctx.log.info(TAG, `token stored: ${token !== null}`);
  const date = localDate(ctx.date());
  const attempts: Attempt[] = [];
  for (const v of VARIANTS) {
    if (v.needsToken && !token) {
      continue;
    }
    const a = await attempt(ctx, v, token, 'today', date);
    ctx.log.info(TAG, describeAttempt(a), {contentType: a.contentType});
    attempts.push(a);
  }
  const best = attempts.find(a => a.json !== null) ?? null;
  const lines = attempts.map(describeAttempt);
  if (!token) {
    lines.push('No NYT token stored: only the no-token request was tried.');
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
    const saved = await savePrivately(ctx, date, best.json);
    lines.push(
      saved ? 'Kept privately for M2.1.' : "Couldn't keep it privately.",
    );
  } else {
    lines.push('No JSON puzzle came back.');
  }
  ctx.log.info(TAG, 'summary', lines);
  return lines.join('\n');
}

async function savePrivately(
  ctx: ProbeContext,
  date: string,
  json: unknown,
): Promise<boolean> {
  try {
    const r = await ctx.sdk.getPluginDirPath();
    if (!r.ok || !r.value) {
      return false;
    }
    const dir = `${r.value}/nyt`;
    await ctx.files.mkdir(dir);
    // Holds the answers: plugin-private only, never logged or shared.
    await ctx.files.writeUtf8(`${dir}/mini-${date}.json`, JSON.stringify(json));
    return true;
  } catch (e) {
    ctx.log.warn(
      TAG,
      `couldn't keep the puzzle: ${e instanceof Error ? e.name : 'error'}`,
    );
    return false;
  }
}
