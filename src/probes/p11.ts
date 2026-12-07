/**
 * P11 (M-C.0): Minute Cryptic on the device, before building the game.
 *
 * 1. Today's puzzle, asked for three ways: with the zone the device names,
 *    with the clock's offset as an "Etc/GMT±N" zone, and with no zone. Each
 *    answer's status and size are logged, and whether it is the same puzzle
 *    as the first. The first puzzle's JSON is logged by its shape only, plus
 *    whether its date is the device's date and a few lengths (to learn what
 *    the hints' highlight ranges count). The zone's name, the URL and any
 *    puzzle text never reach the log. Nothing is kept.
 * 2. The hint prompt's look: an invented clue, its marked part shown in
 *    several ways in the firmware dialog, for the owner to choose from.
 */
import {fetchMcToday} from '../mc/feed';
import {agreesWithClock, deviceZone} from '../mc/zone';
import {jsonShape} from '../nyt/shape';
import type {Fetched} from '../nyt/feed';
import {localDate} from '../sdk/paths';
import type {ProbeContext} from './context';

const TAG = 'P11';

interface Try {
  label: string;
  tz: string | undefined;
}

const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

function samePuzzle(a: unknown, b: unknown): boolean {
  if (isObject(a) && isObject(b) && 'puzzleId' in a && 'puzzleId' in b) {
    return a.puzzleId === b.puzzleId;
  }
  return JSON.stringify(a) === JSON.stringify(b);
}

/** The feed's date as YYYY-MM-DD, or null. */
function feedDate(json: unknown): string | null {
  const d = isObject(json) ? json.date : undefined;
  const m = typeof d === 'string' ? /^\d{4}-\d{2}-\d{2}/.exec(d) : null;
  return m ? m[0] : null;
}

/**
 * Lengths only: how long the clue is (its parts joined with and without
 * spaces) and the span of the hints' highlight ranges.
 */
export function highlightStats(json: unknown): Record<string, number> | null {
  if (!isObject(json) || !Array.isArray(json.clue)) {
    return null;
  }
  const texts = json.clue.map(p =>
    isObject(p) && typeof p.text === 'string' ? p.text : '',
  );
  const ends: number[] = [];
  for (const h of Array.isArray(json.hints) ? json.hints : []) {
    const ranges = isObject(h) ? h.highlighting : undefined;
    for (const r of Array.isArray(ranges) ? ranges : []) {
      if (Array.isArray(r)) {
        ends.push(...r.filter((x): x is number => typeof x === 'number'));
      }
    }
  }
  return {
    clueParts: texts.length,
    clueChars: texts.join('').length,
    clueCharsSpaced: texts.join(' ').length,
    ranges: ends.length / 2,
    ...(ends.length > 0
      ? {lowest: Math.min(...ends), highest: Math.max(...ends)}
      : {}),
  };
}

/** P11: today's Minute Cryptic, three ways; shape only. */
export async function probeMinuteCryptic(
  ctx: ProbeContext,
  intl?: unknown,
): Promise<string> {
  const now = ctx.date();
  // `intl` for tests; undefined means the device's own.
  const zone = deviceZone(now, intl);
  const agrees =
    zone.name === null ? null : agreesWithClock(zone.name, now, intl);
  const zoneFacts = {
    named: zone.name !== null,
    agreesWithClock: agrees,
    offsetInWholeHours: zone.offsetZone !== null,
  };
  ctx.log.info(TAG, 'time zone (never its name)', zoneFacts);
  const tries: Try[] = [
    ...(zone.name !== null ? [{label: 'device zone', tz: zone.name}] : []),
    ...(zone.offsetZone !== null
      ? [{label: 'offset zone', tz: zone.offsetZone}]
      : []),
    {label: 'no zone', tz: undefined},
  ];
  const got: {t: Try; r: Fetched}[] = [];
  for (const t of tries) {
    got.push({t, r: await fetchMcToday(ctx, t.tz, `today (${t.label})`)});
  }
  const first = got.find(g => g.r.json !== null) ?? null;
  const lines = [
    `Time zone: ${
      zone.name !== null
        ? `named by the device${
            agrees === null
              ? ''
              : agrees
              ? ', agrees with the clock'
              : ", doesn't agree with the clock"
          }`
        : 'not named by the device'
    }.`,
    ...got.map(
      g =>
        `${g.t.label}: ${g.r.summary}${
          first && g !== first && g.r.json !== null
            ? `, same puzzle as the ${first.t.label}: ${
                samePuzzle(first.r.json, g.r.json) ? 'yes' : 'no'
              }`
            : ''
        }`,
    ),
  ];
  if (first) {
    const json = first.r.json;
    ctx.log.info(
      TAG,
      `shape of the answer (${first.t.label})`,
      jsonShape(json),
    );
    const date = feedDate(json);
    lines.push(
      `Its date is ${
        date === null
          ? 'missing'
          : date === localDate(now)
          ? "today's on this device"
          : "not today's on this device"
      }.`,
    );
    ctx.log.info(TAG, 'clue and highlight lengths', highlightStats(json));
    lines.push('Shape of the answer written to the log.');
  } else {
    lines.push('No puzzle came back.');
  }
  ctx.log.info(TAG, 'summary', lines);
  return lines.join('\n');
}

/** Each letter in Unicode's sans-serif bold (fonts may lack them). */
export function sansBold(s: string): string {
  return [...s]
    .map(ch => {
      const c = ch.charCodeAt(0);
      if (c >= 65 && c <= 90) {
        return String.fromCodePoint(0x1d5d4 + c - 65);
      }
      if (c >= 97 && c <= 122) {
        return String.fromCodePoint(0x1d5ee + c - 97);
      }
      return ch;
    })
    .join('');
}

/** Each character with a combining underline (fonts may not join them). */
export function underlined(s: string): string {
  return [...s].map(ch => `${ch}̲`).join('');
}

/** An invented clue and its marked part (not from any puzzle). */
const SAMPLE = {
  marked: 'Small dog',
  rest: 'follows the cat round the yard (7)',
};

/** The ways a hint could mark the clue's parts, as the dialog shows them. */
export function hintStyleSamples(): string {
  const {marked, rest} = SAMPLE;
  return [
    'Hint styles: which reads best? (An invented clue; the marked part is the first two words.)',
    '',
    `1. [${marked}] ${rest}`,
    `2. ${marked.toUpperCase()} ${rest}`,
    `3. «${marked}» ${rest}`,
    `4. ${underlined(marked)} ${rest}`,
    `5. ${sansBold(marked)} ${rest}`,
    `6. ▶${marked}◀ ${rest}`,
    `7. ${marked} ${rest}`,
    `    → points to: ${marked}`,
    '',
    'Note the number, and whether 4 or 5 shows boxes or gaps.',
  ].join('\n');
}

/** P11: shows the hint styles in the firmware dialog (view closed first). */
export async function showHintStyles(ctx: ProbeContext): Promise<string> {
  ctx.log.info(TAG, 'hint styles shown (invented clue)');
  return hintStyleSamples();
}
