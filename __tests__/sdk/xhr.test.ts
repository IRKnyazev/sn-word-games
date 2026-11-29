import {xhrFetcher, type XhrLike} from '../../src/sdk/xhr';

class FakeXhr implements XhrLike {
  static last: FakeXhr;
  withCredentials = true; // React Native's default
  timeout = 0;
  status = 0;
  responseText = '';
  responseURL = '';
  headers: Record<string, string> = {};
  url = '';
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  onabort: (() => void) | null = null;
  sentWith: {withCredentials: boolean; timeout: number} | null = null;
  constructor() {
    FakeXhr.last = this;
  }
  open(_m: string, url: string) {
    this.url = url;
  }
  setRequestHeader(k: string, v: string) {
    this.headers[k] = v;
  }
  getResponseHeader(k: string) {
    return k === 'content-type' ? 'application/json' : null;
  }
  send() {
    this.sentWith = {
      withCredentials: this.withCredentials,
      timeout: this.timeout,
    };
  }
}

const fetcher = xhrFetcher(() => new FakeXhr());

describe('xhrFetcher', () => {
  it('turns the cookie store off, sets a native timeout and our headers', async () => {
    const p = fetcher('https://www.nytimes.com/x.json', 20000, {
      Cookie: 'NYT-S=t',
    });
    const x = FakeXhr.last;
    expect(x.sentWith).toEqual({withCredentials: false, timeout: 20000});
    expect(x.headers).toEqual({Accept: 'application/json', Cookie: 'NYT-S=t'});
    x.status = 200;
    x.responseText = '{"a":1}';
    x.responseURL = 'https://www.nytimes.com/x.json';
    x.onload!();
    const r = await p;
    expect(r.status).toBe(200);
    expect(r.url).toBe('https://www.nytimes.com/x.json');
    expect(await r.text()).toBe('{"a":1}');
  });

  it('reports the final URL after a redirect', async () => {
    const p = fetcher('https://www.nytimes.com/a', 1000);
    FakeXhr.last.status = 200;
    FakeXhr.last.responseURL = 'https://other.example/b';
    FakeXhr.last.onload!();
    expect((await p).url).toBe('https://other.example/b');
  });

  it.each([
    ['onerror', 'NetworkError'],
    ['ontimeout', 'TimeoutError'],
    ['onabort', 'AbortError'],
  ] as const)(
    '%s rejects with %s and no header values',
    async (event, name) => {
      const p = fetcher('https://www.nytimes.com/a', 1000, {
        'nyt-s': 'SECRET-TOKEN',
      });
      FakeXhr.last[event]!();
      await expect(p).rejects.toMatchObject({name});
      await expect(p).rejects.not.toThrow(/SECRET-TOKEN/);
    },
  );
});
