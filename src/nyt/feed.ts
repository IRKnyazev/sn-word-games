/**
 * Getting the NYT Mini feed (M2). Facts from P8 on the owner's Manta
 * (2026-11-29): `…/v6/puzzle/mini.json` and `…/mini/YYYY-MM-DD.json`
 * answer 200 with `X-Games-Auth-Bypass: true` even without a token; the
 * token (as `Cookie: NYT-S=…`) is kept for when the NYT asks for it.
 *
 * The token is only ever sent to www.nytimes.com, never after a redirect
 * elsewhere, and never logged. Logs carry statuses and sizes only.
 */
import type {ProbeContext} from '../probes/context';
import {fileTokenStore, type TokenStore} from './token';

export const NYT_HOST = 'www.nytimes.com';
export const MINI_BASE = `https://${NYT_HOST}/svc/crosswords/v6/puzzle`;

/** The host of an https URL, or null. */
export function hostOf(url: string | undefined): string | null {
  const m = /^https:\/\/([^/:?#]+)/i.exec(url ?? '');
  return m ? m[1].toLowerCase() : null;
}

export function miniUrl(date?: string): string {
  return date ? `${MINI_BASE}/mini/${date}.json` : `${MINI_BASE}/mini.json`;
}

export const BASE_HEADERS: Readonly<Record<string, string>> = {
  'X-Games-Auth-Bypass': 'true',
};

export async function privateDir(ctx: ProbeContext): Promise<string | null> {
  const r = await ctx.sdk.getPluginDirPath();
  return r.ok ? r.value ?? null : null;
}

/** The token store, in the plugin's private folder. */
export function tokenStore(ctx: ProbeContext): TokenStore {
  return fileTokenStore(ctx.files, () => privateDir(ctx));
}

export type FeedResult =
  | {ok: true; json: unknown; usedToken: boolean}
  | {ok: false; message: string};

const TAG = 'nyt';

/**
 * GETs one feed URL. The token goes only to www.nytimes.com; an answer that
 * came from another host (a redirect) is never accepted.
 */
async function get(
  ctx: ProbeContext,
  url: string,
  token: string | null,
): Promise<
  | {status: number; json: unknown; offSite: boolean}
  | {status: null; error: string}
> {
  if (token !== null && hostOf(url) !== NYT_HOST) {
    throw new Error('the token is only ever sent to www.nytimes.com');
  }
  const headers = token
    ? {...BASE_HEADERS, Cookie: `NYT-S=${token}`}
    : BASE_HEADERS;
  const t0 = ctx.now();
  try {
    const res = await ctx.fetch(url, 20000, headers);
    const offSite = res.url !== undefined && hostOf(res.url) !== hostOf(url);
    const body = await res.text();
    let json: unknown = null;
    if (res.status === 200 && !offSite) {
      try {
        json = JSON.parse(body);
      } catch {
        json = null;
      }
    }
    ctx.log.info(
      TAG,
      `GET ${token ? 'with' : 'without'} token: HTTP ${res.status}${
        offSite ? ` from ${hostOf(res.url) ?? 'elsewhere'} (redirected)` : ''
      }${json !== null ? ', JSON' : ''}, ${body.length} chars, ${
        ctx.now() - t0
      } ms`,
    );
    return {status: res.status, json, offSite};
  } catch (e) {
    const name = e instanceof Error ? e.name : 'error';
    ctx.log.warn(TAG, `GET failed: ${name}, ${ctx.now() - t0} ms`);
    return {status: null, error: name};
  }
}

/**
 * The Mini feed (today's, or a date's): without the token first; with it
 * only if the NYT asks (401/403) and one is stored.
 */
export async function fetchMiniFeed(
  ctx: ProbeContext,
  date?: string,
): Promise<FeedResult> {
  const url = miniUrl(date);
  const plain = await get(ctx, url, null);
  if (plain.status === null) {
    return {
      ok: false,
      message: "Couldn't reach the NYT. Check Wi-Fi and try again.",
    };
  }
  if (plain.offSite) {
    return {
      ok: false,
      message: 'The NYT sent the request somewhere else, so nothing was used.',
    };
  }
  if (plain.json !== null) {
    return {ok: true, json: plain.json, usedToken: false};
  }
  if (plain.status === 401 || plain.status === 403) {
    const token = await tokenStore(ctx).load();
    if (!token) {
      return {
        ok: false,
        message:
          'The NYT wants your subscription token for this. Put it in nyt-s.txt and use Puzzles → NYT → Import NYT token.',
      };
    }
    const withToken = await get(ctx, url, token);
    if (
      withToken.status !== null &&
      !withToken.offSite &&
      withToken.json !== null
    ) {
      return {ok: true, json: withToken.json, usedToken: true};
    }
    return {
      ok: false,
      message:
        withToken.status === 401 || withToken.status === 403
          ? "The NYT didn't accept your token; it may have expired. Import a fresh one."
          : "Couldn't get the puzzle from the NYT. Try again later.",
    };
  }
  return {
    ok: false,
    message:
      plain.status === 200
        ? "The NYT's answer wasn't a puzzle."
        : `The NYT answered ${plain.status}. Try again later.`,
  };
}
