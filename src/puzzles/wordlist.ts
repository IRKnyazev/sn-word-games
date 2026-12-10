/**
 * The NYT Wordle's word list on the device (owner, 2026-12-10: "on the
 * Supernote I can submit words that are not accepted on the real game").
 *
 * It is downloaded from the web game's own files (src/nyt/wordlist.ts) and
 * kept in the plugin's private folder with the feeds: never in shared
 * storage, never logged (counts only), never committed. Installing an
 * update empties that folder, so it is downloaded again when needed.
 *
 * - Today's Wordle downloads it when there is none, or the kept one is more
 *   than a week old (the NYT adds words now and then).
 * - CHECK downloads it only when there is none, and works without it.
 * - A failed refresh keeps the old list. If the game's files were fetched
 *   but held no list, no new download is tried for six hours; if the page
 *   itself couldn't be used, for an hour (so CHECK doesn't download it
 *   every time). A network failure is tried again at once.
 */
import {fetchText, privateDir} from '../nyt/feed';
import {
  chunkName,
  findWordList,
  scriptUrls,
  tryOrder,
  WORDLE_PAGE_URL,
} from '../nyt/wordlist';
import type {ProbeContext} from '../probes/context';
import {localDate} from '../sdk/paths';
import {isGranted} from '../sdk/permissions';
import {PERMISSION} from '../sdk/types';

const TAG = 'word list';

/** Days before a kept list is downloaded again by Today's Wordle. */
export const STALE_DAYS = 7;

/** How long to leave it after the game's files held no list. */
export const GIVE_UP_MS = 6 * 60 * 60 * 1000;

/** How long to leave it after the page couldn't be used. */
export const PAGE_RETRY_MS = 60 * 60 * 1000;

/** At most this much script is downloaded looking for the list. */
export const MAX_SCRIPT_CHARS = 4_000_000;

export function wordListFile(dir: string): string {
  return `${dir}/nyt/wordle-words.json`;
}

/** The words the game takes as guesses (the answer is always taken too). */
export interface WordList {
  has(word: string): boolean;
  readonly size: number;
  /** The local date it was downloaded (YYYY-MM-DD). */
  readonly fetched: string;
  /** The script chunk it came from, tried first next time. */
  readonly source: string | null;
}

interface Kept {
  version: 1;
  fetched: string;
  source: string | null;
  words: string;
}

let kept: WordList | null = null;
/** No download is tried before this time (ms), after one that failed. */
let retryAt: number | null = null;

/** For tests: forget the list held in memory and any give-up. */
export function clearWordListCache(): void {
  kept = null;
  retryAt = null;
}

function makeList(
  words: readonly string[],
  fetched: string,
  source: string | null,
): WordList {
  const set = new Set(words.map(w => w.toLowerCase()));
  return {
    has: word => set.has(word.toLowerCase()),
    size: set.size,
    fetched,
    source,
  };
}

/** The kept list, or null (none, or unreadable). */
export async function loadWordList(
  ctx: ProbeContext,
): Promise<WordList | null> {
  if (kept) {
    return kept;
  }
  const dir = await privateDir(ctx);
  if (!dir || !(await ctx.files.exists(wordListFile(dir)))) {
    return null;
  }
  try {
    const k = JSON.parse(await ctx.files.readUtf8(wordListFile(dir))) as Kept;
    const words = typeof k.words === 'string' ? k.words.split(',') : [];
    if (
      k.version !== 1 ||
      typeof k.fetched !== 'string' ||
      words.length === 0 ||
      !words.every(w => /^[a-z]{5}$/.test(w))
    ) {
      ctx.log.warn(TAG, 'kept list not readable; not used');
      return null;
    }
    kept = makeList(
      words,
      k.fetched,
      typeof k.source === 'string' ? k.source : null,
    );
    return kept;
  } catch (e) {
    ctx.log.warn(TAG, `kept list: ${e instanceof Error ? e.name : 'error'}`);
    return null;
  }
}

async function keep(
  ctx: ProbeContext,
  words: readonly string[],
  fetched: string,
  source: string | null,
): Promise<boolean> {
  try {
    const dir = await privateDir(ctx);
    if (!dir) {
      return false;
    }
    await ctx.files.mkdir(`${dir}/nyt`);
    const k: Kept = {version: 1, fetched, source, words: words.join(',')};
    await ctx.files.writeUtf8(wordListFile(dir), JSON.stringify(k));
    return true;
  } catch (e) {
    ctx.log.warn(TAG, `not kept: ${e instanceof Error ? e.name : 'error'}`);
    return false;
  }
}

export type Downloaded =
  | {ok: true; words: string[]; source: string}
  | {ok: false; why: 'network' | 'page' | 'no list'};

/**
 * The list from the web game: its page, then its scripts until one holds
 * it (the chunk it was in last time first, then from the page's end).
 * Logs labels and counts only, never an address or a word.
 */
export async function downloadWordList(
  ctx: ProbeContext,
  last: string | null = null,
): Promise<Downloaded> {
  const t0 = ctx.now();
  const page = await fetchText(ctx, WORDLE_PAGE_URL, 'wordle page', TAG);
  if (page.text === null) {
    return {ok: false, why: page.status === null ? 'network' : 'page'};
  }
  const urls = tryOrder(scriptUrls(page.text), last);
  let chars = 0;
  let tried = 0;
  for (const url of urls) {
    if (chars >= MAX_SCRIPT_CHARS) {
      break;
    }
    tried++;
    ctx.state.heartbeat(ctx.now());
    const js = await fetchText(ctx, url, `wordle script ${tried}`, TAG);
    if (js.text === null) {
      if (js.status === null) {
        return {ok: false, why: 'network'};
      }
      continue;
    }
    chars += js.text.length;
    const words = findWordList(js.text);
    if (words) {
      ctx.log.info(TAG, 'found', {
        words: words.length,
        scripts: tried,
        of: urls.length,
        kB: Math.round(chars / 1024),
        ms: ctx.now() - t0,
      });
      return {ok: true, words, source: chunkName(url)};
    }
  }
  ctx.log.warn(TAG, 'not found in the game files', {
    scripts: tried,
    of: urls.length,
    kB: Math.round(chars / 1024),
    // The size cap stopped the search before every script was tried.
    capped: tried < urls.length,
  });
  return {ok: false, why: urls.length === 0 ? 'page' : 'no list'};
}

/** Whole days from one YYYY-MM-DD to another. */
function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Number.isNaN(a) || Number.isNaN(b)
    ? Infinity
    : Math.round((b - a) / 86_400_000);
}

/**
 * The word list: the kept one, downloaded first if there is none, or (with
 * `when` 'if-stale') if it is more than a week old. Null when there is
 * none and it couldn't be downloaded. Never asks for a permission: without
 * network access it uses what is kept.
 */
export async function wordleWordList(
  ctx: ProbeContext,
  when: 'if-missing' | 'if-stale',
): Promise<WordList | null> {
  const have = await loadWordList(ctx);
  const today = localDate(ctx.date());
  if (
    have &&
    (when === 'if-missing' || daysBetween(have.fetched, today) <= STALE_DAYS)
  ) {
    return have;
  }
  if (retryAt !== null && ctx.now() < retryAt) {
    return have;
  }
  const perm = await ctx.sdk.hasPermission(PERMISSION.internet);
  if (perm.ok && !isGranted(perm.value)) {
    ctx.log.info(TAG, 'no network permission; not downloading');
    return have;
  }
  const got = await downloadWordList(ctx, have?.source ?? null);
  if (!got.ok) {
    ctx.log.warn(TAG, `not downloaded (${got.why})`, {
      keptOne: have !== null,
    });
    if (got.why !== 'network') {
      retryAt =
        ctx.now() + (got.why === 'no list' ? GIVE_UP_MS : PAGE_RETRY_MS);
    }
    return have;
  }
  retryAt = null;
  kept = makeList(got.words, today, got.source);
  if (!(await keep(ctx, got.words, today, got.source))) {
    ctx.log.warn(TAG, 'used for now, but not kept');
  }
  return kept;
}
