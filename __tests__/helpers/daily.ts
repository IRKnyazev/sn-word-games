/**
 * Invented daily-Crossword-sized puzzles (15×15 and 21×21): a made-up block
 * pattern, placeholder letters and invented clue text. Not NYT content.
 */
import {buildGridPuzzle, type GridPuzzleDef} from '../../src/model/grid';

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const WORDS =
  'invented clue words about nothing in particular written only so the layout has text of every length to wrap'.split(
    ' ',
  );

function clue(k: number): string {
  // Mostly short, some long (two or three lines), like real clue lists.
  const len = k % 9 === 0 ? 70 : k % 4 === 0 ? 40 : 14 + ((k * 7) % 18);
  let s = '';
  for (let i = k; s.length < len; i++) {
    s += (s ? ' ' : '') + WORDS[i % WORDS.length];
  }
  return s.slice(0, len).trim();
}

/** A side×side grid with a block every few squares. */
export function dailyDef(side: 15 | 21): GridPuzzleDef {
  let n = 0;
  const rows = Array.from({length: side}, (_, r) =>
    Array.from({length: side}, (__, c) =>
      r % 4 === 3 && c % 4 === 3 ? '#' : ABC[n++ % 26],
    ).join(''),
  );
  const any = new Proxy({}, {get: () => 'x', has: () => true}) as Record<
    number,
    string
  >;
  const probe = buildGridPuzzle({
    id: 'probe',
    title: 't',
    byline: 'b',
    rows,
    across: any,
    down: any,
  });
  const across: Record<number, string> = {};
  const down: Record<number, string> = {};
  probe.entries.forEach((e, k) => {
    (e.direction === 'across' ? across : down)[e.number] = clue(k);
  });
  return {
    id: 'x',
    kind: 'daily',
    title: 'x',
    byline: 'Invented Setter',
    rows,
    across,
    down,
  };
}
