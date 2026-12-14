/**
 * Getting the NYT crossword feeds (Mini, Midi, the daily Crossword) and
 * Wordle's. `…/v6/puzzle/<kind>.json` and `…/<kind>/YYYY-MM-DD.json` answer
 * 200 to a plain GET: no login, no cookie, no special header (checked
 * 2026-12-14: the same JSON with or without the header earlier versions
 * sent). Nothing secret is ever sent, and an answer that was redirected to
 * another host is never used. Logs carry statuses and sizes only.
 */
import type {GridKind} from '../model/grid';
import type {ProbeContext} from '../probes/context';

export const NYT_HOST = 'www.nytimes.com';
export const MINI_BASE = `https://${NYT_HOST}/svc/crosswords/v6/puzzle`;

/** The host of an https URL, or null. */
export function hostOf(url: string | undefined): string | null {
  const m = /^https:\/\/([^/:?#]+)/i.exec(url ?? '');
  return m ? m[1].toLowerCase() : null;
}

export function miniUrl(date?: string): string {
  return crosswordUrl('mini', date);
}

/** The Mini's or the Midi's feed: today's, or a date's (same v6 shape). */
export function crosswordUrl(kind: GridKind, date?: string): string {
  return date
    ? `${MINI_BASE}/${kind}/${date}.json`
    : `${MINI_BASE}/${kind}.json`;
}

export async function privateDir(ctx: ProbeContext): Promise<string | null> {
  const r = await ctx.sdk.getPluginDirPath();
  return r.ok ? r.value ?? null : null;
}

export type FeedResult =
  | {ok: true; json: unknown}
  /** `offline`: no answer at all (no network, or it timed out). */
  | {ok: false; message: string; offline?: boolean};

const TAG = 'nyt';

export interface Fetched {
  /** null when the request failed. */
  status: number | null;
  /** Parsed JSON for a 200 from www.nytimes.com itself, else null. */
  json: unknown;
  offSite: boolean;
  /** One line for logs and dialogs: status, size, time (no content). */
  summary: string;
}

export function wordleUrl(date: string): string {
  return `https://${NYT_HOST}/svc/wordle/v2/${date}.json`;
}

/** GETs a crossword feed. Never accepts an off-site answer. */
export async function fetchJson(
  ctx: ProbeContext,
  date: string | undefined,
  kind: GridKind = 'mini',
): Promise<Fetched> {
  return fetchUrl(
    ctx,
    crosswordUrl(kind, date),
    `${kind === 'mini' ? '' : `${kind} `}${date ?? 'today'}`,
  );
}

export interface FetchOptions {
  /** Default: none. */
  headers?: Readonly<Record<string, string>>;
  /** The log tag (default 'nyt'). */
  tag?: string;
}

/**
 * GETs a feed URL. Never accepts an off-site answer.
 * Logs the label, never the URL (it can carry a time zone).
 */
export async function fetchUrl(
  ctx: ProbeContext,
  url: string,
  label: string,
  opts: FetchOptions = {},
): Promise<Fetched> {
  const date = label;
  const tag = opts.tag ?? TAG;
  const t0 = ctx.now();
  try {
    const res = await ctx.fetch(url, 20000, opts.headers ?? {});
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
    const summary = `HTTP ${res.status}${
      offSite ? ` from ${hostOf(res.url) ?? 'elsewhere'} (redirected)` : ''
    }${json !== null ? ', JSON' : ''}, ${body.length} chars, ${
      ctx.now() - t0
    } ms`;
    ctx.log.info(tag, `GET ${date}: ${summary}`, {
      contentType: res.contentType,
    });
    return {status: res.status, json, offSite, summary};
  } catch (e) {
    const name = e instanceof Error ? e.name : 'error';
    const summary = `failed (${name}), ${ctx.now() - t0} ms`;
    ctx.log.warn(tag, `GET ${date}: ${summary}`);
    return {status: null, json: null, offSite: false, summary};
  }
}

export interface FetchedText {
  /** null when the request failed. */
  status: number | null;
  /** The body of a 200 from the asked host itself, else null. */
  text: string | null;
  offSite: boolean;
  /** One line for logs: status, size, time (no content). */
  summary: string;
}

/**
 * GETs a page or script as text (no extra headers). Never accepts
 * an answer from another host. Logs the label, never the URL.
 */
export async function fetchText(
  ctx: ProbeContext,
  url: string,
  label: string,
  tag = TAG,
): Promise<FetchedText> {
  const t0 = ctx.now();
  try {
    const res = await ctx.fetch(url, 20000, {});
    const offSite = res.url !== undefined && hostOf(res.url) !== hostOf(url);
    const body = await res.text();
    const text = res.status === 200 && !offSite ? body : null;
    const summary = `HTTP ${res.status}${
      offSite ? ` from ${hostOf(res.url) ?? 'elsewhere'} (redirected)` : ''
    }, ${body.length} chars, ${ctx.now() - t0} ms`;
    ctx.log.info(tag, `GET ${label}: ${summary}`);
    return {status: res.status, text, offSite, summary};
  } catch (e) {
    const name = e instanceof Error ? e.name : 'error';
    const summary = `failed (${name}), ${ctx.now() - t0} ms`;
    ctx.log.warn(tag, `GET ${label}: ${summary}`);
    return {status: null, text: null, offSite: false, summary};
  }
}

/** A crossword feed (today's, or a date's). */
export async function fetchMiniFeed(
  ctx: ProbeContext,
  date?: string,
  kind: GridKind = 'mini',
): Promise<FeedResult> {
  const r = await fetchJson(ctx, date, kind);
  if (r.status === null) {
    return {
      ok: false,
      message: "Couldn't reach the NYT. Check Wi-Fi and try again.",
      offline: true,
    };
  }
  if (r.offSite) {
    return {
      ok: false,
      message: 'The NYT sent the request somewhere else, so nothing was used.',
    };
  }
  if (r.json !== null) {
    return {ok: true, json: r.json};
  }
  if (r.status === 401 || r.status === 403) {
    return {
      ok: false,
      message:
        "The NYT refused the request (it may now need a subscription login, which this plugin doesn't do), so the puzzle couldn't be fetched.",
    };
  }
  return {
    ok: false,
    message:
      r.status === 200
        ? "The NYT's answer wasn't a puzzle."
        : `The NYT answered ${r.status}. Try again later.`,
  };
}
