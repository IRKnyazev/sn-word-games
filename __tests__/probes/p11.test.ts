import {mcTodayUrl, MC_HOST} from '../../src/mc/feed';
import {
  highlightStats,
  hintStyleSamples,
  probeMinuteCryptic,
  sansBold,
  underlined,
} from '../../src/probes/p11';
import type {Fetcher} from '../../src/sdk/types';
import {testContext} from '../helpers/fakes';

// Invented puzzle and zone; not real Minute Cryptic data.
const ZONE = 'Inventedland/Faraway_Town';
const PUZZLE = {
  puzzleId: 4242,
  date: '2026-11-27',
  clue: [
    {text: 'Pretend words', type: 'definition'},
    {text: 'made up here (4)', type: 'wordplay'},
  ],
  answer: 'QZXJ',
  puzzlePieces: [{letter: 'Q'}, {letter: 'Z'}, {letter: 'X'}, {letter: 'J'}],
  letterRevealOrder: [2, 0, 3, 1],
  hints: [
    {
      text: 'An invented hint',
      type: 'definition',
      colour: '#aabbcc',
      highlighting: [[0, 13]],
    },
    {
      text: 'Another invented hint',
      type: 'wordplay',
      colour: '#ccbbaa',
      highlighting: [
        [14, 26],
        [3, 5],
      ],
    },
  ],
  par: 3,
  setterName: 'Nobody Real',
  hasBonus: false,
};

/** An Intl stand-in naming ZONE, agreeing with the test clock. */
const intl = {
  DateTimeFormat: () => ({
    resolvedOptions: () => ({timeZone: ZONE}),
    formatToParts: () =>
      Object.entries({
        year: 2026,
        month: 11,
        day: 27,
        hour: 10,
        minute: 15,
      }).map(([type, v]) => ({type, value: String(v)})),
  }),
};

function setup(
  respond: (url: string) => {
    status: number;
    body: string;
    url?: string;
  } = () => ({
    status: 200,
    body: JSON.stringify(PUZZLE),
  }),
) {
  const calls: {url: string; headers: Record<string, string>}[] = [];
  const fetch: Fetcher = async (url, _ms, headers = {}) => {
    calls.push({url, headers: {...headers}});
    const r = respond(url);
    return {
      status: r.status,
      contentType: 'text/plain',
      url: r.url ?? url,
      text: async () => r.body,
    };
  };
  const ctx = testContext(undefined, {fetch});
  return {ctx, calls};
}

describe('P11: Minute Cryptic feed', () => {
  it('asks with the device zone, the offset zone and no zone, with no NYT headers', async () => {
    const {ctx, calls} = setup();
    const msg = await probeMinuteCryptic(ctx, intl);
    expect(calls.map(c => c.url)).toEqual([
      mcTodayUrl(ZONE),
      expect.stringMatching(
        new RegExp(
          `^https://${MC_HOST.replace(
            /\./g,
            '\\.',
          )}/api/daily_puzzle/today\\?tz=Etc%2F(UTC|GMT[+-]\\d+)$`,
        ),
      ),
      `https://${MC_HOST}/api/daily_puzzle/today`,
    ]);
    expect(calls[0].url).toContain('tz=Inventedland%2FFaraway_Town');
    for (const c of calls) {
      expect(c.headers).toEqual({});
    }
    expect(msg).toMatch(/named by the device, agrees with the clock/);
    expect(msg).toMatch(/device zone: HTTP 200, JSON/);
    expect(msg).toMatch(
      /no zone: HTTP 200, JSON, .*same puzzle as the device zone: yes/,
    );
    expect(msg).toMatch(/Its date is today's on this device/);
    const log = ctx.lines().join('\n');
    expect(log).toMatch(/\[mc\] GET today \(device zone\): HTTP 200/);
    expect(log).toMatch(/\$\.hints\[\]\.highlighting\[\]\[\]: number/);
    expect(log).toMatch(
      /"clueChars":29,"clueCharsSpaced":30,"ranges":3,"lowest":0,"highest":26/,
    );
  });

  it('never logs the zone, the URL or any puzzle text', async () => {
    const {ctx} = setup();
    const msg = await probeMinuteCryptic(ctx, intl);
    const all = `${ctx.lines().join('\n')}\n${msg}`;
    for (const secret of [
      'Inventedland',
      'Faraway',
      'Etc',
      'minutecryptic',
      'tz=',
      'Pretend',
      'invented hint',
      'Nobody',
      'QZXJ',
      '#aabbcc',
    ]) {
      expect(all).not.toContain(secret);
    }
    expect(all).not.toMatch(/\b[QZXJ]\b/);
  });

  it('says when the device names no zone, and when the answers differ', async () => {
    let n = 0;
    const {ctx, calls} = setup(() => ({
      status: 200,
      body: JSON.stringify({...PUZZLE, puzzleId: 4242 + n++}),
    }));
    const msg = await probeMinuteCryptic(ctx, {});
    expect(calls).toHaveLength(2);
    expect(msg).toMatch(/not named by the device/);
    expect(msg).toMatch(/same puzzle as the offset zone: no/);
  });

  it('ignores an answer from another host, and says when none came back', async () => {
    const {ctx} = setup(() => ({
      status: 200,
      body: JSON.stringify(PUZZLE),
      url: 'https://elsewhere.example/x',
    }));
    const msg = await probeMinuteCryptic(ctx, intl);
    expect(msg).toMatch(/from elsewhere\.example \(redirected\)/);
    expect(msg).toMatch(/No puzzle came back/);
    expect(ctx.lines().join('\n')).not.toMatch(/shape of the answer/);
  });

  it('works out lengths only from a clue', () => {
    expect(highlightStats({clue: 'not a list'})).toBeNull();
    expect(highlightStats({clue: [{text: 'ab'}, {}], hints: [{}]})).toEqual({
      clueParts: 2,
      clueChars: 2,
      clueCharsSpaced: 3,
      ranges: 0,
    });
  });
});

describe('P11: hint styles', () => {
  it('shows one invented clue marked seven ways', () => {
    const text = hintStyleSamples();
    for (let i = 1; i <= 7; i++) {
      expect(text).toContain(`\n${i}. `);
    }
    expect(text).toContain('[Small dog]');
    expect(text).toContain('SMALL DOG');
    expect(text).toContain(underlined('Small dog'));
    expect(text).toContain(sansBold('Small dog'));
  });

  it('turns letters into sans-serif bold, and underlines each character', () => {
    expect(sansBold('Az 9!')).toBe('\u{1d5d4}\u{1d607} \u{1d7f5}!');
    expect(underlined('ab')).toBe('a\u0332b\u0332');
  });
});
