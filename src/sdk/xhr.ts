/**
 * HTTPS GET through XMLHttpRequest (M2.0 review):
 * - `withCredentials = false`: React Native then gives the request no cookie
 *   store, so a `Cookie` header we set is sent as written, and nothing a
 *   server sets (an NYT-S cookie included) is saved in the host app's
 *   shared cookie file.
 * - `timeout` is enforced natively (OkHttp), not by a JavaScript timer
 *   (timers can stall after the plugin panel has been shown).
 * - `url` is where the request ended up after redirects.
 */
import type {Fetcher, HttpResponse} from './types';

/** The part of XMLHttpRequest used here (so tests can pass a fake). */
export interface XhrLike {
  open(method: string, url: string): void;
  setRequestHeader(name: string, value: string): void;
  getResponseHeader(name: string): string | null;
  send(): void;
  withCredentials: boolean;
  timeout: number;
  readonly status: number;
  readonly responseText: string;
  readonly responseURL: string;
  onload: (() => void) | null;
  onerror: (() => void) | null;
  ontimeout: (() => void) | null;
  onabort: (() => void) | null;
}

const named = (name: string, message: string) => {
  const e = new Error(message);
  e.name = name;
  return e;
};

export function xhrFetcher(make: () => XhrLike): Fetcher {
  return (url, timeoutMs, headers = {}) =>
    new Promise<HttpResponse>((resolve, reject) => {
      const xhr = make();
      xhr.open('GET', url);
      xhr.withCredentials = false;
      xhr.timeout = timeoutMs;
      xhr.setRequestHeader('Accept', 'application/json');
      for (const [k, v] of Object.entries(headers)) {
        xhr.setRequestHeader(k, v);
      }
      xhr.onload = () => {
        const body = xhr.responseText ?? '';
        resolve({
          status: xhr.status,
          contentType: xhr.getResponseHeader('content-type'),
          url: xhr.responseURL || url,
          text: async () => body,
        });
      };
      // Error messages never include the headers (they may hold the token).
      xhr.onerror = () => reject(named('NetworkError', 'request failed'));
      xhr.ontimeout = () => reject(named('TimeoutError', 'request timed out'));
      xhr.onabort = () => reject(named('AbortError', 'request aborted'));
      xhr.send();
    });
}
