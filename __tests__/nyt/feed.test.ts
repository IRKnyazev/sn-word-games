import {fetchJson, miniUrl} from '../../src/nyt/feed';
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
  // A stored token must still never be sent.
  (ctx.files as any).written.set(`${PRIVATE}/secrets/nyt-s`, TOKEN);
  return {ctx, calls};
}

describe('fetching a feed', () => {
  it('asks without the token and keeps the JSON', async () => {
    const {ctx, calls} = setup();
    const got = await fetchJson(ctx, undefined);
    expect(calls).toEqual([
      {url: miniUrl(), headers: {'X-Games-Auth-Bypass': 'true'}},
    ]);
    expect(got.json).toEqual(PUZZLE);
    expect(got.summary).toMatch(/^HTTP 200, JSON/);
  });

  it('never logs the token, the body or the clue text', async () => {
    const {ctx} = setup();
    const got = await fetchJson(ctx, '2026-12-08');
    const all = `${ctx.lines().join('\n')}\n${got.summary}`;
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
    const got = await fetchJson(ctx, undefined);
    expect(got.offSite).toBe(true);
    expect(got.json).toBeNull();
    expect(got.summary).toMatch(/from login\.example\.com \(redirected\)/);
  });

  it('logs a failed request by error name only', async () => {
    const {ctx} = setup(() => {
      throw new TypeError(`Network request failed ${TOKEN}`);
    });
    const got = await fetchJson(ctx, undefined);
    expect(got.summary).toMatch(/^failed \(TypeError\)/);
    expect(`${ctx.lines().join('\n')}${got.summary}`).not.toContain(TOKEN);
  });
});
