/**
 * Builds a feed shaped like the NYT Mini v6 JSON (as measured by P8) from
 * one of OUR puzzle definitions, so tests never contain NYT content.
 */
import {numberGrid, parseGrid} from '../../src/layout/crossword';
import type {GridPuzzleDef} from '../../src/model/grid';

export function feedFrom(def: GridPuzzleDef, date = '2026-11-29'): any {
  const rows = def.rows;
  const height = rows.length;
  const width = rows[0].length;
  const blocks = parseGrid(rows);
  const numbers = numberGrid(blocks);
  const white = (r: number, c: number) =>
    r >= 0 && r < height && c >= 0 && c < width && !blocks[r][c];
  const clues: any[] = [];
  const across: number[] = [];
  const down: number[] = [];
  for (const [dir, dr, dc, list] of [
    ['Across', 0, 1, across],
    ['Down', 1, 0, down],
  ] as const) {
    for (let r = 0; r < height; r++) {
      for (let c = 0; c < width; c++) {
        if (!white(r, c) || white(r - dr, c - dc) || !white(r + dr, c + dc)) {
          continue;
        }
        const cells: number[] = [];
        for (let rr = r, cc = c; white(rr, cc); rr += dr, cc += dc) {
          cells.push(rr * width + cc);
        }
        const n = numbers[r][c];
        list.push(clues.length);
        clues.push({
          cells,
          direction: dir,
          label: String(n),
          text: [{plain: (dir === 'Across' ? def.across : def.down)[n]}],
          ...(dir === 'Down' ? {list: 1} : {}),
        });
      }
    }
  }
  const cells = rows.flatMap((row, r) =>
    [...row].map((ch, c) => {
      if (blocks[r][c]) {
        return {};
      }
      const mine = clues
        .map((cl, i) => (cl.cells.includes(r * width + c) ? i : -1))
        .filter(i => i >= 0);
      return {
        answer: ch,
        clues: mine,
        ...(numbers[r][c] > 0 ? {label: String(numbers[r][c])} : {}),
        // 1 plain, 2 circled, 3 grey.
        type: def.circled?.includes(`${r}-${c}`)
          ? 2
          : def.shaded?.includes(`${r}-${c}`)
          ? 3
          : 1,
      };
    }),
  );
  return {
    body: [
      {
        board: '<svg>invented</svg>',
        cells,
        clueLists: [
          {name: 'Across', clues: across},
          {name: 'Down', clues: down},
        ],
        clues,
        dimensions: {height, width},
        SVG: {name: 'svg', attributes: [], children: [], styles: []},
      },
    ],
    constructors: ['Invented Constructor'],
    copyright: date.slice(0, 4),
    id: 12345,
    lastUpdated: `${date}T00:00:00.000Z`,
    publicationDate: date,
    subcategory: 2,
  };
}
