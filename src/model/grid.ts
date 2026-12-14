/**
 * Normalised crossword-style puzzle (the Mini now, the full crossword later).
 * Pure data and helpers; no SDK.
 */
import {numberGrid, parseGrid, type BlockGrid} from '../layout/crossword';

export type Direction = 'across' | 'down';

export interface CellRef {
  row: number;
  col: number;
}

export interface Entry {
  /** e.g. "5A", "6D". */
  id: string;
  number: number;
  direction: Direction;
  clue: string;
  cells: CellRef[];
  answer: string;
}

/**
 * Which NYT crossword a grid puzzle is (the Midi gets its own page layout;
 * the daily Crossword a grid page and clue pages).
 */
export type GridKind = 'mini' | 'midi' | 'daily';

export interface GridPuzzle {
  id: string;
  kind: GridKind;
  title: string;
  /** Who made it (shown on the page). */
  byline: string;
  width: number;
  height: number;
  blocks: BlockGrid;
  /** Upper-case answer letter per square; '' for blocks. */
  solution: string[][];
  numbers: number[][];
  entries: Entry[];
  /**
   * White squares printed with a circle (NYT cell type 2), by cell key;
   * a theme's letters, often named in a clue.
   */
  circled?: string[];
  /** White squares printed grey (NYT cell type 3), by cell key. */
  shaded?: string[];
  /** The theme's name (every Midi has one), printed under the title. */
  theme?: string;
  /** The theme's picture over the grid from the start (see ThemePicture). */
  overlay?: ThemePicture;
}

/**
 * A picture the NYT lays over the grid from the start (owner, build 1115:
 * the 11 Dec Midi's "handbags"). It covers the NYT board's viewBox, whose
 * squares start at (3, 3), each (width − 6) / columns wide.
 */
export interface ThemePicture {
  /** https://static01.nyt.com/sp-media/… (never logged). */
  uri: string;
  /** The board's viewBox. */
  width: number;
  height: number;
}

export interface GridPuzzleDef {
  id: string;
  /** Default 'mini'. */
  kind?: GridKind;
  title: string;
  byline: string;
  /** Rows of answer letters, '#' for blocks. */
  rows: string[];
  across: Record<number, string>;
  down: Record<number, string>;
  /** Circled squares, by cell key ("row-col"). */
  circled?: string[];
  /** Grey squares, by cell key. */
  shaded?: string[];
  theme?: string;
  overlay?: ThemePicture;
}

export function cellKey(c: CellRef): string {
  return `${c.row}-${c.col}`;
}

export function entryId(number: number, direction: Direction): string {
  return `${number}${direction === 'across' ? 'A' : 'D'}`;
}

/** Builds and validates a puzzle: every entry needs a clue and vice versa. */
export function buildGridPuzzle(def: GridPuzzleDef): GridPuzzle {
  const rows = def.rows.map(r => r.toUpperCase());
  const blocks = parseGrid(rows);
  const height = blocks.length;
  const width = blocks[0].length;
  for (const [r, row] of rows.entries()) {
    for (const [c, ch] of [...row].entries()) {
      if (!blocks[r][c] && !/^[A-Z]$/.test(ch)) {
        throw new Error(`square ${r},${c} must be a letter A–Z, got "${ch}"`);
      }
    }
  }
  const solution = rows.map((row, r) =>
    [...row].map((ch, c) => (blocks[r][c] ? '' : ch)),
  );
  const numbers = numberGrid(blocks);
  const white = (r: number, c: number) =>
    r >= 0 && r < height && c >= 0 && c < width && !blocks[r][c];

  const entries: Entry[] = [];
  const used = {across: new Set<number>(), down: new Set<number>()};
  for (const direction of ['across', 'down'] as const) {
    const [dr, dc] = direction === 'across' ? [0, 1] : [1, 0];
    for (let r = 0; r < height; r++) {
      for (let c = 0; c < width; c++) {
        const starts =
          white(r, c) && !white(r - dr, c - dc) && white(r + dr, c + dc);
        if (!starts) {
          continue;
        }
        const cells: CellRef[] = [];
        for (let rr = r, cc = c; white(rr, cc); rr += dr, cc += dc) {
          cells.push({row: rr, col: cc});
        }
        const number = numbers[r][c];
        const clue = def[direction][number];
        if (!clue) {
          throw new Error(`missing clue for ${entryId(number, direction)}`);
        }
        used[direction].add(number);
        entries.push({
          id: entryId(number, direction),
          number,
          direction,
          clue,
          cells,
          answer: cells.map(x => solution[x.row][x.col]).join(''),
        });
      }
    }
  }
  for (const direction of ['across', 'down'] as const) {
    for (const n of Object.keys(def[direction]).map(Number)) {
      if (!used[direction].has(n)) {
        throw new Error(
          `clue ${entryId(n, direction)} has no entry in the grid`,
        );
      }
    }
  }
  // Marked squares must be white ones; a duplicate counts once.
  const marked = (keys: string[] | undefined): string[] => {
    const out = new Set<string>();
    for (const k of keys ?? []) {
      const m = /^(\d+)-(\d+)$/.exec(k);
      if (!m || !white(Number(m[1]), Number(m[2]))) {
        throw new Error(`marked square ${k} isn't a white square`);
      }
      out.add(k);
    }
    return [...out];
  };
  const circled = marked(def.circled);
  const shaded = marked(def.shaded);
  return {
    id: def.id,
    kind: def.kind ?? 'mini',
    title: def.title,
    byline: def.byline,
    width,
    height,
    blocks,
    solution,
    numbers,
    entries,
    ...(circled.length > 0 ? {circled} : {}),
    ...(shaded.length > 0 ? {shaded} : {}),
    ...(def.theme ? {theme: def.theme} : {}),
    ...(def.overlay ? {overlay: def.overlay} : {}),
  };
}

/** Every white square, row by row. */
export function whiteCells(p: GridPuzzle): CellRef[] {
  const out: CellRef[] = [];
  for (let r = 0; r < p.height; r++) {
    for (let c = 0; c < p.width; c++) {
      if (!p.blocks[r][c]) {
        out.push({row: r, col: c});
      }
    }
  }
  return out;
}
