/**
 * The structure of a JSON document without its content, for logs (P8).
 *
 * Every path gets one line: arrays with their lengths, objects with their
 * keys, numbers with their range (or, for a few distinct small integers,
 * the values: type codes, indices), and strings only by kind and length:
 * "letter" (one A–Z), "letters" (A–Z only), "digits", "date", "html", "url",
 * "text". String content is never included, so clues, answers and tokens
 * can't reach a log.
 */

type Kind =
  | 'empty'
  | 'letter'
  | 'letters'
  | 'digits'
  | 'date'
  | 'url'
  | 'html'
  | 'text';

export function stringKind(s: string): Kind {
  if (s === '') {
    return 'empty';
  }
  if (/^[A-Za-z]$/.test(s)) {
    return 'letter';
  }
  if (/^[A-Za-z]+$/.test(s)) {
    return 'letters';
  }
  if (/^\d+$/.test(s)) {
    return 'digits';
  }
  if (/^\d{4}-\d{2}-\d{2}([T ][\d:.]+Z?)?$/.test(s)) {
    return 'date';
  }
  if (/^https?:\/\//.test(s)) {
    return 'url';
  }
  if (/<[a-z/][^>]*>|&[a-z#0-9]+;/i.test(s)) {
    return 'html';
  }
  return 'text';
}

/** Objects with more keys than this are maps: their keys are never logged. */
const MAP_KEYS = 20;

/**
 * Keys that look like data rather than field names are logged as "*": ids,
 * dates and numbers (not starting with a letter), all-capital words (an
 * answer like "CRANE" used as a key) and anything long or unusual.
 */
export function isDataKey(k: string): boolean {
  return !/^[a-z_][A-Za-z0-9_]{0,40}$/.test(k) || /^[A-Z0-9_]+$/.test(k);
}

interface Stats {
  count: number;
  types: Map<string, number>;
  arrayLengths: number[];
  keys: Map<string, number>;
  numbers: number[];
  strings: {kind: Kind; length: number}[];
  bools: {t: number; f: number};
}

const newStats = (): Stats => ({
  count: 0,
  types: new Map(),
  arrayLengths: [],
  keys: new Map(),
  numbers: [],
  strings: [],
  bools: {t: 0, f: 0},
});

const typeOf = (v: unknown) =>
  v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v;

/** Walks the value, merging every array's elements into one path ("[]"). */
function collect(
  v: unknown,
  path: string,
  depth: number,
  out: Map<string, Stats>,
  limits: {maxDepth: number; maxKeys: number},
): void {
  let s = out.get(path);
  if (!s) {
    s = newStats();
    out.set(path, s);
  }
  s.count++;
  const t = typeOf(v);
  s.types.set(t, (s.types.get(t) ?? 0) + 1);
  if (depth >= limits.maxDepth) {
    return;
  }
  if (Array.isArray(v)) {
    s.arrayLengths.push(v.length);
    for (const item of v) {
      collect(item, `${path}[]`, depth + 1, out, limits);
    }
  } else if (t === 'object') {
    const entries = Object.entries(v as Record<string, unknown>);
    // A map with many keys is data keyed by data: fold every key.
    const foldAll = entries.length > MAP_KEYS;
    for (const [k, child] of entries.slice(0, limits.maxKeys)) {
      const key = foldAll || isDataKey(k) ? '*' : k;
      s.keys.set(key, (s.keys.get(key) ?? 0) + 1);
      collect(child, `${path}.${key}`, depth + 1, out, limits);
    }
    if (entries.length > limits.maxKeys) {
      s.keys.set('…', entries.length - limits.maxKeys);
    }
  } else if (t === 'number') {
    s.numbers.push(v as number);
  } else if (t === 'string') {
    s.strings.push({
      kind: stringKind(v as string),
      length: (v as string).length,
    });
  } else if (t === 'boolean') {
    if (v) {
      s.bools.t++;
    } else {
      s.bools.f++;
    }
  }
}

/** "a–b" (or "a"); a loop, since spreading a huge array overflows the stack. */
function range(xs: readonly number[]): string {
  if (xs.length === 0) {
    return '';
  }
  let lo = xs[0];
  let hi = xs[0];
  for (const x of xs) {
    lo = x < lo ? x : lo;
    hi = x > hi ? x : hi;
  }
  return lo === hi ? `${lo}` : `${lo}–${hi}`;
}

function describeStats(s: Stats): string {
  const parts: string[] = [];
  const types = [...s.types.entries()]
    .map(([t, n]) => (s.types.size > 1 ? `${t}×${n}` : t))
    .join('|');
  parts.push(s.count > 1 ? `${types} (${s.count})` : types);
  if (s.arrayLengths.length > 0) {
    parts.push(`len ${range(s.arrayLengths)}`);
  }
  if (s.keys.size > 0) {
    parts.push(
      `{${[...s.keys.entries()]
        .map(([k, n]) => (n === s.count ? k : `${k}?`))
        .join(', ')}}`,
    );
  }
  if (s.numbers.length > 0) {
    const distinct = [...new Set(s.numbers)].sort((a, b) => a - b);
    const small = distinct.every(
      n => Number.isInteger(n) && Math.abs(n) < 1000,
    );
    parts.push(
      small && distinct.length <= 8
        ? `values ${distinct.join(',')}`
        : `range ${range(s.numbers)}`,
    );
  }
  if (s.strings.length > 0) {
    const kinds = new Map<Kind, number>();
    for (const x of s.strings) {
      kinds.set(x.kind, (kinds.get(x.kind) ?? 0) + 1);
    }
    parts.push(
      `${[...kinds.entries()]
        .map(([k, n]) => `${k}×${n}`)
        .join(' ')}, length ${range(s.strings.map(x => x.length))}`,
    );
  }
  if (s.bools.t + s.bools.f > 0) {
    parts.push(`true×${s.bools.t} false×${s.bools.f}`);
  }
  return parts.join(', ');
}

/** One line per path, e.g. "$.body[].cells[].answer: string (25), letter×21 …". */
export function jsonShape(
  value: unknown,
  opts: {maxDepth?: number; maxKeys?: number; maxLines?: number} = {},
): string[] {
  const out = new Map<string, Stats>();
  collect(value, '$', 0, out, {
    maxDepth: opts.maxDepth ?? 8,
    maxKeys: opts.maxKeys ?? 60,
  });
  const lines = [...out.entries()].map(
    ([path, s]) => `${path}: ${describeStats(s)}`,
  );
  const max = opts.maxLines ?? 250;
  return lines.length > max
    ? [...lines.slice(0, max), `… ${lines.length - max} more paths`]
    : lines;
}
