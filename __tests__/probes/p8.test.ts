import {
  forgetToken,
  importToken,
  miniUrl,
  probeMiniFeed,
  probeWordleFeed,
} from '../../src/probes/p8';
import {tokenDropPath} from '../../src/sdk/paths';
import type {Fetcher} from '../../src/sdk/types';
import {fakeSdk, ok, testContext} from '../helpers/fakes';

// Invented token and puzzle; not real NYT data.
const TOKEN = 'inventedTokenValue0123456789^abc.def';
const PRIVATE = '/data/user/0/host/files/plugins/x';
const PUZZLE = {
  body: [
    {
      cells: [{answer: 'Q'}, {answer: 'Z'}],
      clues: [{text: [{plain: 'Invented clue words'}]}],
    },
  ],
};

function setup(respond?: () => {status: number; body: string; url?: string}) {
  const calls: {url: string; headers: Record<string, string>}[] = [];
  const fetch: Fetcher = async (url, _ms, headers = {}) => {
    calls.push({url, headers: {...headers}});
    const r = respond ? respond() : {status: 200, body: JSON.stringify(PUZZLE)};
    return {
      status: r.status,
      contentType: 'application/json',
      url: r.url ?? url,
      text: async () => r.body,
    };
  };
  const sdk = fakeSdk({getPluginDirPath: async () => ok(PRIVATE)});
  const ctx = testContext(sdk, {fetch});
  (ctx.files as any).written.set(`${PRIVATE}/secrets/nyt-s`, TOKEN);
  return {ctx, calls, files: ctx.files as any};
}

describe('P8: NYT Mini feed', () => {
  it('asks for today and by date without the token, logs the shape, keeps nothing', async () => {
    const {ctx, calls, files} = setup();
    const msg = await probeMiniFeed(ctx);
    expect(calls.map(c => c.url)).toEqual([
      miniUrl(),
      expect.stringMatching(/\/mini\/\d{4}-\d{2}-\d{2}\.json$/),
    ]);
    for (const c of calls) {
      expect(c.headers).toEqual({'X-Games-Auth-Bypass': 'true'});
    }
    expect(msg).toMatch(/today: HTTP 200, JSON/);
    expect(ctx.lines().join('\n')).toMatch(
      /\$\.body\[\]\.cells\[\]\.answer: string \(2\), letter×2/,
    );
    expect(
      [...files.written.keys()].some((k: string) => k.includes('/nyt/')),
    ).toBe(false);
  });

  it('never logs the token, the body or the clue text', async () => {
    const {ctx} = setup();
    const all = `${ctx.lines().join('\n')}\n${await probeMiniFeed(ctx)}`;
    expect(all).not.toContain(TOKEN);
    expect(all).not.toContain('Invented clue');
    expect(all).not.toMatch(/\b[QZ]\b/);
  });

  it('ignores an answer that came from another host', async () => {
    const {ctx} = setup(() => ({
      status: 200,
      body: JSON.stringify(PUZZLE),
      url: 'https://login.example.com/x',
    }));
    const msg = await probeMiniFeed(ctx);
    expect(msg).toMatch(/from login\.example\.com \(redirected\)/);
    expect(msg).toMatch(/No JSON puzzle came back/);
  });

  it('logs a failed request by error name only', async () => {
    const {ctx} = setup(() => {
      throw new TypeError(`Network request failed ${TOKEN}`);
    });
    const msg = await probeMiniFeed(ctx);
    expect(msg).toMatch(/today: failed \(TypeError\)/);
    expect(`${ctx.lines().join('\n')}${msg}`).not.toContain(TOKEN);
  });
});

describe('importing and forgetting the token', () => {
  it('imports from the drop file and forgets it', async () => {
    const sdk = fakeSdk({getPluginDirPath: async () => ok(PRIVATE)});
    const ctx = testContext(sdk);
    (ctx.files as any).written.set(
      tokenDropPath(ctx.files.externalRoot),
      `NYT-S=${TOKEN}`,
    );
    expect(await importToken(ctx)).toMatch(/imported/);
    expect(await forgetToken(ctx)).toBe('NYT token deleted.');
    expect(await forgetToken(ctx)).toMatch(/no NYT token/);
    expect(ctx.lines().join('\n')).not.toContain(TOKEN);
  });
});

describe('P8: Wordle feed', () => {
  it('logs only the shape of the Wordle feed', async () => {
    // Invented values; not NYT data.
    const feed = {
      id: 1,
      solution: 'qwert',
      print_date: '2026-11-29',
      days_since_launch: 9,
      editor: 'Invented Editor',
    };
    const sdk = fakeSdk();
    const ctx = testContext(sdk, {
      fetch: async (url: string) => ({
        status: 200,
        contentType: 'application/json',
        url,
        text: async () => JSON.stringify(feed),
      }),
    });
    const msg = await probeWordleFeed(ctx);
    expect(msg).toMatch(/wordle \d{4}-\d{2}-\d{2}: HTTP 200, JSON/);
    const log = ctx.lines().join('\n');
    expect(log).toMatch(/\$\.solution: string, letters×1, length 5/);
    expect(log).not.toMatch(/qwert|Invented Editor/);
  });
});
