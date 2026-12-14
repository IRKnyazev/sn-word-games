/**
 * The NYT Mini feed (v6 JSON) → a GridPuzzleDef. Shape measured on the
 * device by P8 (2026-11-29), field names only:
 *
 *   { body: [ { dimensions: {width, height},
 *               cells: [ {} | {answer, clues: [i, j], label?, type} ],  // row-major
 *                      // type 1 plain, 2 circled, 3 grey
 *               clues: [ {cells: [k...], direction: "Across"|"Down",
 *                         label: "1", text: [{plain}|{formatted}], list?} ],
 *               clueLists: [ {name, clues: [i...]} ], board, SVG,
 *               overlays?: {beforeStart?: n, afterSolve?: n} } ],
 *     publicationDate: "YYYY-MM-DD", constructors: [..], id,
 *     title?: the Midi's theme, assets?: [ {uri} ], ... }
 *
 * `board` is the grid as SVG (viewBox "0 0 W H"); an overlay numbers an
 * asset from 1 (measured on the 11 Dec 2026 Midi, owner, build 1115).
 *
 * Every check throws a FeedError whose message never contains clue text or
 * answers, so errors can be logged.
 */
import {
  buildGridPuzzle,
  type GridKind,
  type GridPuzzle,
  type GridPuzzleDef,
  type ThemePicture,
} from '../model/grid';

/**
 * Largest grid side each kind may have (the Midi measured 10×9; the daily
 * Crossword is 15×15, 21×21 on Sundays, a few days a year 22 or 23 wide).
 */
const MAX_SIDE: Record<GridKind, number> = {mini: 9, midi: 15, daily: 25};

/** "nyt-YYYY-MM-DD" for a Mini, "nyt-midi-YYYY-MM-DD" for a Midi. */
export function nytPuzzleId(date: string, kind: GridKind = 'mini'): string {
  return kind === 'mini' ? `nyt-${date}` : `nyt-${kind}-${date}`;
}

export function kindName(kind: GridKind): 'Mini' | 'Midi' | 'Crossword' {
  return kind === 'midi' ? 'Midi' : kind === 'daily' ? 'Crossword' : 'Mini';
}

/** The date an NYT puzzle id names ("nyt-midi-2026-12-08" → 2026-12-08). */
export function puzzleDate(id: string): string | null {
  const m = /^nyt-(?:[a-z]+-)?(\d{4}-\d{2}-\d{2})$/.exec(id);
  return m ? m[1] : null;
}

export type FeedProblem =
  | 'shape' // not the JSON we know
  | 'size' // dimensions we can't lay out
  | 'rebus' // a square holds more than one letter (or not A–Z)
  | 'numbering'; // the feed's clue numbers don't match the grid

export class FeedError extends Error {
  constructor(readonly problem: FeedProblem, message: string) {
    super(message);
    this.name = 'FeedError';
  }
}

/** A square's `type` in the feed: circled, or filled grey. */
export const CELL_CIRCLED = 2;
export const CELL_SHADED = 3;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  mdash: '—',
  ndash: '–',
  hellip: '…',
};

/** Clue text for printing: tags removed, entities decoded, spaces tidied. */
export function cleanClue(text: string): string {
  return text
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === '#') {
        const code =
          e[1] === 'x' || e[1] === 'X'
            ? parseInt(e.slice(2), 16)
            : parseInt(e.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code < 0x110000
          ? String.fromCodePoint(code)
          : m;
      }
      return NAMED[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function clueText(text: unknown): string {
  const parts = Array.isArray(text) ? text : [];
  for (const p of parts) {
    if (isObject(p) && typeof p.plain === 'string' && p.plain.trim()) {
      return cleanClue(p.plain);
    }
  }
  for (const p of parts) {
    if (isObject(p) && typeof p.formatted === 'string') {
      return cleanClue(p.formatted);
    }
  }
  return '';
}

/** "Sunday, November 29, 2026" from "2026-11-29" (no time-zone shifts). */
export function longDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const days = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ];
  const months = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${days[weekday]}, ${months[m - 1]} ${d}, ${y}`;
}

/** Turns the feed into a puzzle definition (validated again by buildGridPuzzle). */
export function parseMiniFeed(
  json: unknown,
  kind: GridKind = 'mini',
): GridPuzzleDef {
  if (!isObject(json) || !Array.isArray(json.body) || !isObject(json.body[0])) {
    throw new FeedError('shape', 'no body[0]');
  }
  const date = json.publicationDate;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new FeedError('shape', 'no publicationDate');
  }
  const body = json.body[0];
  const dims = body.dimensions;
  const width = isObject(dims) ? dims.width : undefined;
  const height = isObject(dims) ? dims.height : undefined;
  if (
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    !Number.isInteger(width) ||
    !Number.isInteger(height)
  ) {
    throw new FeedError('shape', 'no dimensions');
  }
  const max = MAX_SIDE[kind];
  if (width < 3 || height < 3 || width > max || height > max) {
    throw new FeedError('size', `grid ${width}×${height}`);
  }
  const cells = body.cells;
  if (!Array.isArray(cells) || cells.length !== width * height) {
    throw new FeedError(
      'shape',
      `cells: ${Array.isArray(cells) ? cells.length : 'missing'}`,
    );
  }

  // Rows of letters, '#' for blocks. Any square without an answer is a block.
  // A lettered square's type: 1 plain, 2 circled, 3 grey (as two open NYT
  // converters read it; owner, build 1112: the Midi's circles were missing).
  const rows: string[] = [];
  const circled: string[] = [];
  const shaded: string[] = [];
  for (let r = 0; r < height; r++) {
    let row = '';
    for (let c = 0; c < width; c++) {
      const cell = cells[r * width + c];
      const answer = isObject(cell) ? cell.answer : undefined;
      const type = isObject(cell) ? cell.type : undefined;
      if (answer !== undefined && type === CELL_CIRCLED) {
        circled.push(`${r}-${c}`);
      } else if (answer !== undefined && type === CELL_SHADED) {
        shaded.push(`${r}-${c}`);
      }
      if (answer === undefined) {
        if (
          isObject(cell) &&
          (cell.label !== undefined || cell.clues !== undefined)
        ) {
          // A numbered or clued square with no letter isn't a block.
          throw new FeedError(
            'shape',
            `square ${r + 1},${c + 1} has no answer`,
          );
        }
        row += '#';
      } else if (typeof answer === 'string' && /^[A-Za-z]$/.test(answer)) {
        row += answer.toUpperCase();
      } else {
        throw new FeedError('rebus', `square ${r + 1},${c + 1}`);
      }
    }
    rows.push(row);
  }

  // Clues by direction and number, each checked against its cells.
  const clues = body.clues;
  if (!Array.isArray(clues) || clues.length === 0) {
    throw new FeedError('shape', 'no clues');
  }
  const across: Record<number, string> = {};
  const down: Record<number, string> = {};
  const clueCells = new Map<string, number[]>();
  for (const [i, clue] of clues.entries()) {
    if (!isObject(clue)) {
      throw new FeedError('shape', `clue ${i}`);
    }
    const dir =
      typeof clue.direction === 'string' ? clue.direction.toLowerCase() : '';
    const number = Number(clue.label);
    if ((dir !== 'across' && dir !== 'down') || !Number.isInteger(number)) {
      throw new FeedError('shape', `clue ${i}: direction or label`);
    }
    const idx = Array.isArray(clue.cells) ? clue.cells : [];
    // The first cell is where the entry starts; it must carry the number.
    const first = typeof idx[0] === 'number' ? idx[0] : -1;
    const start = cells[first];
    const label = isObject(start) ? Number(start.label) : NaN;
    if (first < 0 || label !== number) {
      throw new FeedError('numbering', `clue ${number}${dir[0].toUpperCase()}`);
    }
    const text = clueText(clue.text);
    const id = `${number}${dir[0].toUpperCase()}`;
    if (!text) {
      throw new FeedError('shape', `clue ${id}: no text`);
    }
    const list = dir === 'across' ? across : down;
    if (list[number] !== undefined) {
      throw new FeedError('shape', `clue ${id} appears twice`);
    }
    list[number] = text;
    clueCells.set(
      id,
      idx.filter((x): x is number => typeof x === 'number'),
    );
  }

  // The feed's own squares for each clue must be the grid's entry, so a
  // transposed or unusual feed is refused rather than printed wrongly.
  let built: GridPuzzle;
  try {
    built = buildGridPuzzle({
      id: 'check',
      title: '',
      byline: '',
      rows,
      across,
      down,
    });
  } catch {
    throw new FeedError('numbering', 'clues and grid disagree');
  }
  for (const e of built.entries) {
    const want = e.cells.map(c => c.row * width + c.col);
    const got = clueCells.get(e.id) ?? [];
    if (want.length !== got.length || want.some((v, k) => v !== got[k])) {
      throw new FeedError('numbering', `clue ${e.id}: squares differ`);
    }
  }

  // One plain line: control characters out, at most 60 characters.
  const theme =
    typeof json.title === 'string'
      ? [...json.title]
          .filter(ch => ch >= ' ' && ch !== '\u007f')
          .join('')
          .trim()
          .slice(0, 60)
      : '';
  const overlay = themePicture(json, body, width, height);
  const constructors = Array.isArray(json.constructors)
    ? json.constructors.filter((x): x is string => typeof x === 'string')
    : [];
  return {
    id: nytPuzzleId(date, kind),
    kind,
    title: `The ${kindName(kind)} · ${longDate(date)}`,
    byline:
      constructors.length > 0 ? constructors.join(' & ') : 'The New York Times',
    rows,
    across,
    down,
    ...(circled.length > 0 ? {circled} : {}),
    ...(shaded.length > 0 ? {shaded} : {}),
    ...(theme ? {theme} : {}),
    ...(overlay ? {overlay} : {}),
  };
}

/** Where a theme picture may come from: the NYT's own media host. */
const THEME_URI =
  /^https:\/\/static01\.nyt\.com\/sp-media\/[A-Za-z0-9._-]{1,200}$/;

/**
 * The picture laid over the grid from the start, if the feed has one: the
 * asset `overlays.beforeStart` names, from the NYT's media host, with the
 * board's viewBox (its squares must fit it). `afterSolve` is a picture for
 * after solving (it would give the answers away) and is left out.
 */
export function themePicture(
  json: Record<string, unknown>,
  body: Record<string, unknown>,
  columns: number,
  rows: number,
): ThemePicture | null {
  const overlays = body.overlays;
  const n = isObject(overlays) ? overlays.beforeStart : undefined;
  const assets = Array.isArray(json.assets) ? json.assets : [];
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) {
    return null;
  }
  const asset = assets[n - 1];
  const uri = isObject(asset) ? asset.uri : undefined;
  if (typeof uri !== 'string' || !THEME_URI.test(uri)) {
    return null;
  }
  const m =
    typeof body.board === 'string'
      ? /viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/.exec(body.board)
      : null;
  if (!m) {
    return null;
  }
  const width = Number(m[1]);
  const height = Number(m[2]);
  const cellW = (width - 6) / columns;
  const cellH = (height - 6) / rows;
  if (!(cellW > 0) || Math.abs(cellW - cellH) > 0.5) {
    return null;
  }
  return {uri, width, height};
}
