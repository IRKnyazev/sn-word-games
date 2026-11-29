/**
 * The Wordle page (M3): a 6×5 grid of large squares, one guess per row,
 * and REVEAL / CHECK in the same places as on the Mini (so the page-button
 * handling is shared). Our own plain design.
 */
import {cellKey} from '../model/grid';
import type {Rect, Size} from './geometry';
import {MANTA_PAGE} from './probe';
import type {Cell, Group, PageLayout, Shape, Zone} from './types';

export const WORDLE_ROWS = 6;
export const WORDLE_COLS = 5;
export const WORDLE_CELL = 230;
const GAP = 26;
const BORDER = 4;

/** Inside a square's border: where a feedback tile goes. */
export const WORDLE_TILE = WORDLE_CELL - 2 * BORDER;

const TEXT_GREY = 0x60;
const LABEL_GREY = 0x80;
const BUTTON_FILL = 0xe6;

export interface WordleLayout {
  page: PageLayout;
  /** cellRects[row][col] */
  cellRects: Rect[][];
  /** Inner rect of each square, by "row-col". */
  tileRects: Record<string, Rect>;
  /** A small out-of-the-way area for the hairline that keeps batches non-empty. */
  anchorZone: Rect;
}

export function wordleLayout(
  id: string,
  title: string,
  size: Size = MANTA_PAGE,
): WordleLayout {
  const s = size.width / MANTA_PAGE.width;
  const u = (n: number) => Math.round(n * s);
  const R = (left: number, top: number, w: number, h: number): Rect => ({
    left: u(left),
    top: u(top),
    right: u(left + w),
    bottom: u(top + h),
  });
  const shapes: Shape[] = [];
  const text = (
    x: number,
    y: number,
    t: string,
    sz: number,
    opts: {weight?: 400 | 700; anchor?: 'start' | 'middle'; grey?: number} = {},
  ) =>
    shapes.push({
      kind: 'text',
      at: {x: u(x), y: u(y)},
      text: t,
      size: u(sz),
      weight: opts.weight ?? 400,
      anchor: opts.anchor ?? 'start',
      grey: opts.grey ?? 0,
    });

  text(120, 150, title, 52, {weight: 700});
  text(120, 200, 'Five letters, six guesses', 28, {grey: TEXT_GREY});

  const gridW = WORDLE_COLS * WORDLE_CELL + (WORDLE_COLS - 1) * GAP;
  const left0 = Math.round((MANTA_PAGE.width - gridW) / 2);
  const top0 = 300;
  const cells: Cell[] = [];
  const groups: Group[] = [];
  const cellRects: Rect[][] = [];
  const tileRects: Record<string, Rect> = {};
  for (let r = 0; r < WORDLE_ROWS; r++) {
    const row: Rect[] = [];
    const ids: string[] = [];
    for (let c = 0; c < WORDLE_COLS; c++) {
      const rect = R(
        left0 + c * (WORDLE_CELL + GAP),
        top0 + r * (WORDLE_CELL + GAP),
        WORDLE_CELL,
        WORDLE_CELL,
      );
      shapes.push({kind: 'rect', rect, strokeWidth: u(BORDER), stroke: 0});
      const key = cellKey({row: r, col: c});
      cells.push({id: key, kind: 'letter', rect});
      tileRects[key] = {
        left: rect.left + u(BORDER),
        top: rect.top + u(BORDER),
        right: rect.right - u(BORDER),
        bottom: rect.bottom - u(BORDER),
      };
      row.push(rect);
      ids.push(key);
    }
    cellRects.push(row);
    groups.push({
      id: `row${r + 1}`,
      level: 'word',
      label: `Row ${r + 1}`,
      cellIds: ids,
    });
  }
  const gridBottom = top0 + WORDLE_ROWS * WORDLE_CELL + (WORDLE_ROWS - 1) * GAP;
  text(
    MANTA_PAGE.width / 2,
    gridBottom + 80,
    'Write one guess per row, then tap CHECK.',
    30,
    {
      anchor: 'middle',
      grey: TEXT_GREY,
    },
  );

  // Buttons: the same rects as the Mini's.
  const zones: Zone[] = [];
  const button = (zid: string, label: string, left: number) => {
    const r = R(left, 2280, 320, 130);
    shapes.push({
      kind: 'rect',
      rect: r,
      strokeWidth: u(4),
      stroke: 0,
      fill: BUTTON_FILL,
    });
    text(left + 160, 2360, label, 44, {weight: 700, anchor: 'middle'});
    zones.push({id: zid, label, rect: r});
  };
  button('REVEAL', 'REVEAL', 120);
  button('CHECK', 'CHECK', 1480);
  text(960, 2490, `Supernote Puzzles · ${title}`, 26, {
    anchor: 'middle',
    grey: LABEL_GREY,
  });

  return {
    page: {
      id: `wordle-${id}`,
      title,
      size,
      shapes,
      cells,
      groups,
      zones,
      areas: {},
    },
    cellRects,
    tileRects,
    anchorZone: R(24, 1600, 40, 40),
  };
}
