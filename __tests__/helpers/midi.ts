/**
 * An invented Midi-sized puzzle (10×9, 39 entries): a made-up block
 * pattern, placeholder letters and invented clue text. Not NYT content.
 */
import {buildGridPuzzle, type GridPuzzleDef} from '../../src/model/grid';

const SHAPE = [
  '#....#....',
  '.....#....',
  '....#.....',
  '...#...#..',
  '##......##',
  '..#...#...',
  '.....#....',
  '....#.....',
  '....#....#',
];

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
let n = 0;
const ROWS = SHAPE.map(r =>
  [...r].map(ch => (ch === '#' ? '#' : ABC[n++ % 26])).join(''),
);

const WORDS =
  'invented clue words about nothing in particular for layout tests only'.split(
    ' ',
  );
function clue(k: number): string {
  const len = k === 3 ? 56 : 18 + ((k * 7) % 20);
  let s = '';
  for (let i = k; s.length < len; i++) {
    s += (s ? ' ' : '') + WORDS[i % WORDS.length];
  }
  return s.slice(0, len);
}

function withClues(): GridPuzzleDef {
  const any = new Proxy({}, {get: () => 'x', has: () => true}) as Record<
    number,
    string
  >;
  const probe = buildGridPuzzle({
    id: 'probe',
    title: 't',
    byline: 'b',
    rows: ROWS,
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
    kind: 'midi',
    title: 'x',
    byline: 'Invented Setter',
    rows: ROWS,
    across,
    down,
  };
}

export const MIDI_DEF: GridPuzzleDef = withClues();
