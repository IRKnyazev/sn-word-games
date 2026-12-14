/**
 * Finding the NYT Wordle's word list in the web game's own files. Pure.
 *
 * Measured from the cloud session (2026-12-10, structure only): the list of
 * words the game accepts as guesses isn't a published dictionary or an
 * endpoint. It is one JavaScript array of quoted five-letter lower-case
 * words (14,855 that day) in one of the script files that
 * www.nytimes.com/games/wordle/index.html loads from
 * www.nytimes.com/games-assets/v2/ (the second to last). The game shows
 * "Not in word list" unless the guess is the answer or in that array.
 *
 * Nothing from the list is ever committed or logged: tests use invented
 * words.
 */
import {NYT_HOST} from './feed';

/** The web game's page; its scripts hold the list. */
export const WORDLE_PAGE_URL = `https://${NYT_HOST}/games/wordle/index.html`;

/** Fewer words than this isn't the guess list (it had 14,855). */
export const MIN_WORDS = 10_000;

const SCRIPT =
  /^https:\/\/www\.nytimes\.com\/games-assets\/v2\/[A-Za-z0-9_.-]+\.js(?:\?[A-Za-z0-9_.=&-]*)?$/;

/**
 * The script files the page loads from the NYT's own games folder, in page
 * order, once each. Anything from another host or folder is left out.
 */
export function scriptUrls(html: string): string[] {
  const out: string[] = [];
  const re = /<script\b[^>]*?\bsrc=["']([^"']+)["']/gi;
  for (let m = re.exec(html); m !== null; m = re.exec(html)) {
    const src = m[1].startsWith('/') ? `https://${NYT_HOST}${m[1]}` : m[1];
    if (SCRIPT.test(src) && !out.includes(src)) {
      out.push(src);
    }
  }
  return out;
}

/** A script's chunk name: "1234" for ".../1234.abcd….js". */
export function chunkName(url: string): string {
  const file = url.slice(url.lastIndexOf('/') + 1);
  return file.slice(0, file.indexOf('.') >= 0 ? file.indexOf('.') : undefined);
}

/**
 * The order to try the scripts in: the chunk that held the list last time
 * first, then from the end of the page (where the list has been).
 */
export function tryOrder(urls: readonly string[], last?: string | null) {
  const rest = [...urls].reverse();
  const i = last ? rest.findIndex(u => chunkName(u) === last) : -1;
  return i > 0 ? [rest[i], ...rest.slice(0, i), ...rest.slice(i + 1)] : rest;
}

const isLower = (c: number) => c >= 97 && c <= 122;
const isSpace = (c: number) => c === 32 || c === 9 || c === 10 || c === 13;

/**
 * The words of an array that starts at `open` (a "[") if it holds nothing
 * but quoted five-letter lower-case words; else null. Linear: no regex, so
 * a long array can't strain the device's regex engine.
 */
function readArray(js: string, open: number): {words: string[]; end: number} {
  const words: string[] = [];
  let i = open + 1;
  for (;;) {
    while (i < js.length && isSpace(js.charCodeAt(i))) {
      i++;
    }
    const q = js[i];
    if (q !== '"' && q !== "'") {
      return {words: [], end: i};
    }
    for (let k = 1; k <= 5; k++) {
      if (!isLower(js.charCodeAt(i + k))) {
        return {words: [], end: i};
      }
    }
    if (js[i + 6] !== q) {
      return {words: [], end: i};
    }
    words.push(js.slice(i + 1, i + 6));
    i += 7;
    while (i < js.length && isSpace(js.charCodeAt(i))) {
      i++;
    }
    if (js[i] === ']') {
      return {words, end: i + 1};
    }
    if (js[i] !== ',') {
      return {words: [], end: i};
    }
    i++;
  }
}

/**
 * The longest array of quoted five-letter lower-case words in a script,
 * without repeats, if it has at least `min` words; else null.
 */
export function findWordList(js: string, min = MIN_WORDS): string[] | null {
  let best: string[] = [];
  let at = js.indexOf('[');
  while (at !== -1) {
    const {words, end} = readArray(js, at);
    if (words.length > best.length) {
      best = words;
    }
    at = js.indexOf('[', Math.max(end, at + 1));
  }
  const unique = [...new Set(best)];
  return unique.length >= min ? unique : null;
}
