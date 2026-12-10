import {MIN_WORDS, WORDLE_PAGE_URL} from '../../src/nyt/wordlist';
import {
  clearWordListCache,
  downloadWordList,
  GIVE_UP_MS,
  PAGE_RETRY_MS,
  loadWordList,
  MAX_SCRIPT_CHARS,
  wordleWordList,
  wordListFile,
} from '../../src/puzzles/wordlist';
import {PERMISSION, type Fetcher} from '../../src/sdk/types';
import {fakeSdk, ok, testContext} from '../helpers/fakes';
import {inventedWords} from '../helpers/words';

// An invented page, scripts and words: nothing here comes from the NYT.
const PRIVATE = '/data/user/0/host/files/plugins/x';
const A = 'https://www.nytimes.com/games-assets/v2';
const WORDS = inventedWords(MIN_WORDS + 20);
const LIST_JS = `self.chunk=[0,{1:function(){const l=[${WORDS.map(
  w => `"${w}"`,
).join(',')}]}}]`;

function page(scripts: string[]): string {
  return scripts.map(s => `<script src="${A}/${s}"></script>`).join('\n');
}

const DEFAULT_SITE: Record<string, string> = {
  [WORDLE_PAGE_URL]: page(['100.a.js', '200.b.js', '300.c.js', 'wordle.d.js']),
  [`${A}/100.a.js`]: 'var x=1;',
  [`${A}/200.b.js`]: LIST_JS,
  [`${A}/300.c.js`]: 'var y=["short","words"];',
  [`${A}/wordle.d.js`]: 'var z=2;',
};

function setup(
  site: Record<string, string> = DEFAULT_SITE,
  opts: {
    fetch?: Fetcher;
    internet?: number;
    now?: () => number;
  } = {},
) {
  const fetched: string[] = [];
  const sdk = fakeSdk({
    getPluginDirPath: async () => ok(PRIVATE),
    hasPermission: async (p: string) =>
      ok(p === PERMISSION.internet ? opts.internet ?? 2 : 2),
  });
  const ctx = testContext(sdk, {
    now: opts.now,
    fetch:
      opts.fetch ??
      (async url => {
        fetched.push(url);
        const body = site[url];
        return {
          status: body === undefined ? 404 : 200,
          contentType: 'text/plain',
          url,
          text: async () => body ?? 'not found',
        };
      }),
  });
  return {ctx, fetched, files: ctx.files as any};
}

/** Nothing from the list, and no address, may reach the log. */
function expectQuietLog(lines: string[]) {
  const log = lines.join('\n');
  for (const w of WORDS.slice(0, 50)) {
    expect(log).not.toContain(`"${w}"`);
    expect(log).not.toMatch(new RegExp(`\\b${w}\\b`));
  }
  expect(log).not.toContain('https://');
  expect(log).not.toContain('games-assets');
}

const kept = (words: string[], fetched: string, source = '200') =>
  JSON.stringify({version: 1, fetched, source, words: words.join(',')});

beforeEach(() => clearWordListCache());

describe('downloading the word list', () => {
  it('reads the page, then its scripts from the end until one holds the list', async () => {
    const {ctx, fetched} = setup();
    const got = await downloadWordList(ctx);
    expect(got).toEqual({ok: true, words: WORDS, source: '200'});
    expect(fetched).toEqual([
      WORDLE_PAGE_URL,
      `${A}/wordle.d.js`,
      `${A}/300.c.js`,
      `${A}/200.b.js`,
    ]);
    expect(ctx.lines().join('\n')).toMatch(
      /found.*"words":10020,"scripts":3,"of":4/,
    );
    expectQuietLog(ctx.lines());
  });

  it("tries last time's chunk first", async () => {
    const {ctx, fetched} = setup();
    await downloadWordList(ctx, '200');
    expect(fetched).toEqual([WORDLE_PAGE_URL, `${A}/200.b.js`]);
  });

  it('says why when there is no list', async () => {
    const offline = setup(DEFAULT_SITE, {
      fetch: async () => {
        const e = new Error('request failed');
        e.name = 'NetworkError';
        throw e;
      },
    });
    expect(await downloadWordList(offline.ctx)).toEqual({
      ok: false,
      why: 'network',
    });
    const noPage = setup({});
    expect(await downloadWordList(noPage.ctx)).toEqual({
      ok: false,
      why: 'page',
    });
    const noList = setup({...DEFAULT_SITE, [`${A}/200.b.js`]: 'var w=0;'});
    expect(await downloadWordList(noList.ctx)).toEqual({
      ok: false,
      why: 'no list',
    });
    expect(noList.fetched).toHaveLength(5);
    expectQuietLog(noList.ctx.lines());
  });

  it('never uses an answer from another host', async () => {
    const {ctx} = setup(DEFAULT_SITE, {
      fetch: async url => ({
        status: 200,
        contentType: 'text/html',
        url: 'https://elsewhere.example.com/',
        text: async () => DEFAULT_SITE[url] ?? '',
      }),
    });
    expect(await downloadWordList(ctx)).toEqual({ok: false, why: 'page'});
  });

  it('stops looking after a few megabytes of scripts', async () => {
    const big = 'x'.repeat(MAX_SCRIPT_CHARS / 2 + 1);
    const names = ['1.a.js', '2.b.js', '3.c.js', '4.d.js', '5.e.js'];
    const site: Record<string, string> = {[WORDLE_PAGE_URL]: page(names)};
    for (const n of names) {
      site[`${A}/${n}`] = big;
    }
    const {ctx, fetched} = setup(site);
    expect(await downloadWordList(ctx)).toEqual({ok: false, why: 'no list'});
    expect(fetched).toHaveLength(1 + 2);
  });
});

describe('the kept word list', () => {
  it('is downloaded when there is none, kept privately and read back', async () => {
    const {ctx, files} = setup();
    const list = await wordleWordList(ctx, 'if-missing');
    expect(list?.size).toBe(WORDS.length);
    expect(list?.has(WORDS[7])).toBe(true);
    expect(list?.has(WORDS[7].toUpperCase())).toBe(true);
    expect(list?.has('zzzzz')).toBe(false);
    const file = JSON.parse(files.written.get(wordListFile(PRIVATE)));
    expect(file).toMatchObject({
      version: 1,
      fetched: '2026-11-27',
      source: '200',
    });
    clearWordListCache();
    const again = await loadWordList(ctx);
    expect(again?.size).toBe(WORDS.length);
    expect(again?.source).toBe('200');
    expectQuietLog(ctx.lines());
  });

  it('is used as kept when one is there, however old, for CHECK', async () => {
    const {ctx, files, fetched} = setup();
    files.written.set(wordListFile(PRIVATE), kept(['abcde'], '2026-01-01'));
    const list = await wordleWordList(ctx, 'if-missing');
    expect(list?.has('abcde')).toBe(true);
    expect(fetched).toEqual([]);
  });

  it("is downloaded again by Today's Wordle when over a week old, and kept if that fails", async () => {
    const fresh = setup();
    fresh.files.written.set(
      wordListFile(PRIVATE),
      kept(['abcde'], '2026-11-20'),
    );
    expect((await wordleWordList(fresh.ctx, 'if-stale'))?.size).toBe(1);
    expect(fresh.fetched).toEqual([]);

    clearWordListCache();
    const old = setup();
    old.files.written.set(wordListFile(PRIVATE), kept(['abcde'], '2026-11-19'));
    const list = await wordleWordList(old.ctx, 'if-stale');
    expect(list?.size).toBe(WORDS.length);
    expect(old.fetched[0]).toBe(WORDLE_PAGE_URL);
    // Last time's chunk is tried first.
    expect(old.fetched[1]).toBe(`${A}/200.b.js`);

    clearWordListCache();
    const failing = setup({});
    failing.files.written.set(
      wordListFile(PRIVATE),
      kept(['abcde'], '2026-11-01'),
    );
    expect((await wordleWordList(failing.ctx, 'if-stale'))?.has('abcde')).toBe(
      true,
    );
    expect(failing.ctx.lines().join('\n')).toMatch(
      /not downloaded \(page\).*"keptOne":true/,
    );
  });

  it('is null when there is none and it cannot be downloaded', async () => {
    const {ctx, files} = setup({});
    expect(await wordleWordList(ctx, 'if-missing')).toBeNull();
    expect(files.written.has(wordListFile(PRIVATE))).toBe(false);
  });

  it('is not downloaded without network permission (nothing asks for it)', async () => {
    const {ctx, fetched} = setup(DEFAULT_SITE, {internet: 0});
    expect(await wordleWordList(ctx, 'if-missing')).toBeNull();
    expect(fetched).toEqual([]);
    expect(ctx.sdk.requestPermission).not.toHaveBeenCalled();
  });

  it('is not looked for again for a while when the game files held none', async () => {
    let t = 1_000_000;
    const site = {...DEFAULT_SITE, [`${A}/200.b.js`]: 'var w=0;'};
    const {ctx, fetched} = setup(site, {now: () => t});
    expect(await wordleWordList(ctx, 'if-missing')).toBeNull();
    const first = fetched.length;
    t += GIVE_UP_MS - 1;
    expect(await wordleWordList(ctx, 'if-missing')).toBeNull();
    expect(fetched).toHaveLength(first);
    t += 2;
    await wordleWordList(ctx, 'if-missing');
    expect(fetched.length).toBeGreaterThan(first);
  });

  it('is not looked for again for an hour when the page is no use', async () => {
    let t = 1_000_000;
    const site = {...DEFAULT_SITE, [WORDLE_PAGE_URL]: '<p>no scripts</p>'};
    const {ctx, fetched} = setup(site, {now: () => t});
    expect(await wordleWordList(ctx, 'if-missing')).toBeNull();
    expect(fetched).toHaveLength(1);
    t += PAGE_RETRY_MS - 1;
    expect(await wordleWordList(ctx, 'if-missing')).toBeNull();
    expect(fetched).toHaveLength(1);
    t += 2;
    await wordleWordList(ctx, 'if-missing');
    expect(fetched).toHaveLength(2);
  });

  it('says when the size cap stopped the search', async () => {
    const big = 'x'.repeat(MAX_SCRIPT_CHARS);
    const site = {...DEFAULT_SITE, [`${A}/wordle.d.js`]: big};
    const {ctx} = setup(site);
    expect(await wordleWordList(ctx, 'if-missing')).toBeNull();
    expect(ctx.lines().join('\n')).toMatch(
      /not found in the game files \{"scripts":1,"of":4,"kB":\d+,"capped":true\}/,
    );
  });

  it('tries again at once after a network failure', async () => {
    let online = false;
    const {ctx} = setup(DEFAULT_SITE, {
      fetch: async url => {
        if (!online) {
          const e = new Error('request failed');
          e.name = 'NetworkError';
          throw e;
        }
        return {
          status: 200,
          contentType: 'text/plain',
          url,
          text: async () => DEFAULT_SITE[url] ?? '',
        };
      },
    });
    expect(await wordleWordList(ctx, 'if-missing')).toBeNull();
    online = true;
    expect((await wordleWordList(ctx, 'if-missing'))?.size).toBe(WORDS.length);
  });

  it('is not used when the kept file is damaged, and is downloaded again', async () => {
    const {ctx, files} = setup();
    files.written.set(wordListFile(PRIVATE), '{not json');
    expect(await loadWordList(ctx)).toBeNull();
    files.written.set(
      wordListFile(PRIVATE),
      JSON.stringify({version: 1, fetched: '2026-11-27', words: 'ab,CDEFG'}),
    );
    expect(await loadWordList(ctx)).toBeNull();
    expect((await wordleWordList(ctx, 'if-missing'))?.size).toBe(WORDS.length);
  });
});
