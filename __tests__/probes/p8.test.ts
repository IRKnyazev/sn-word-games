import {
  forgetToken,
  importToken,
  miniUrl,
  probeMiniFeed,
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

function setup(
  opts: {
    token?: boolean;
    respond?: (headers: Record<string, string>) => {
      status: number;
      body: string;
    };
  } = {},
) {
  const calls: {url: string; headers: Record<string, string>}[] = [];
  const fetch: Fetcher = async (url, _ms, headers = {}) => {
    calls.push({url, headers: {...headers}});
    const r = opts.respond
      ? opts.respond({...headers})
      : headers.Cookie || headers['nyt-s']
      ? {status: 200, body: JSON.stringify(PUZZLE)}
      : {status: 403, body: '<html>Forbidden</html>'};
    return {
      status: r.status,
      contentType: 'application/json',
      url: (r as {url?: string}).url ?? url,
      text: async () => r.body,
    };
  };
  const sdk = fakeSdk({getPluginDirPath: async () => ok(PRIVATE)});
  const ctx = testContext(sdk, {fetch});
  if (opts.token) {
    (ctx.files as any).written.set(`${PRIVATE}/secrets/nyt-s`, TOKEN);
  }
  return {ctx, calls, files: ctx.files as any};
}

describe('P8: NYT Mini feed', () => {
  it('with no token tries only the plain request and says so', async () => {
    const {ctx, calls} = setup();
    const msg = await probeMiniFeed(ctx);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(miniUrl());
    expect(calls[0].headers).toEqual({'X-Games-Auth-Bypass': 'true'});
    expect(msg).toMatch(/today \/ no token: HTTP 403/);
    expect(msg).toMatch(/No NYT token stored/);
    expect(msg).toMatch(/No JSON puzzle came back/);
  });

  it('tries the cookie and the header, logs the shape, keeps the JSON privately', async () => {
    const {ctx, calls, files} = setup({token: true});
    const msg = await probeMiniFeed(ctx);
    expect(calls.map(c => Object.keys(c.headers).sort().join(','))).toEqual([
      'X-Games-Auth-Bypass',
      'Cookie,X-Games-Auth-Bypass',
      'X-Games-Auth-Bypass,nyt-s',
      'Cookie,X-Games-Auth-Bypass', // by date, with the first variant that worked
    ]);
    expect(calls[1].headers.Cookie).toBe(`NYT-S=${TOKEN}`);
    expect(calls[2].headers['nyt-s']).toBe(TOKEN);
    expect(calls[3].url).toMatch(/\/mini\/\d{4}-\d{2}-\d{2}\.json$/);
    expect(msg).toMatch(/NYT-S cookie: HTTP 200, JSON/);
    expect(msg).toMatch(/Kept privately/);
    const saved = [...files.written.keys()].find((k: string) =>
      k.startsWith(`${PRIVATE}/nyt/mini-`),
    );
    expect(saved).toBeDefined();
    const log = ctx.lines().join('\n');
    expect(log).toMatch(
      /\$\.body\[\]\.cells\[\]\.answer: string \(2\), letter×2/,
    );
  });

  it('never logs the token, the body or the clue text', async () => {
    const {ctx} = setup({token: true});
    const msg = await probeMiniFeed(ctx);
    const all = `${ctx.lines().join('\n')}\n${msg}`;
    expect(all).not.toContain(TOKEN);
    expect(all).not.toContain('Invented clue');
    expect(all).not.toContain('Forbidden');
    expect(all).not.toMatch(/\b[QZ]\b/);
  });

  it('never sends the token after a redirect off www.nytimes.com', async () => {
    const {ctx, calls} = setup({
      token: true,
      respond: () => ({
        status: 200,
        body: '<html>login</html>',
        url: 'https://login.example.com/x',
      }),
    });
    const msg = await probeMiniFeed(ctx);
    expect(calls).toHaveLength(1);
    expect(calls[0].headers).toEqual({'X-Games-Auth-Bypass': 'true'});
    expect(msg).toMatch(/from login\.example\.com \(redirected\)/);
    expect(msg).toMatch(/the token wasn't sent anywhere/);
  });

  it('logs a failed request by error name only', async () => {
    const {ctx} = setup({
      respond: () => {
        throw new TypeError(`Network request failed ${TOKEN}`);
      },
    });
    const msg = await probeMiniFeed(ctx);
    expect(msg).toMatch(/no token: failed \(TypeError\)/);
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
