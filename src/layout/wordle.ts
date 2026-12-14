/**
 * The Wordle page (M3): a 6×5 grid of large squares, one guess per row,
 * and REVEAL / CHECK in the same places as on the Mini (so the page-button
 * handling is shared). Our own plain design.
 *
 * Version 2 (M3.2, owner's request) adds a legend for the two greys under
 * the title and a keyboard under the grid whose keys CHECK shades as
 * letters are tried. Version 1 pages (made before) keep their geometry, so
 * their CHECK still lines up.
 *
 * Version 3 (owner, build 1115) has no REVEAL: the word shows when the
 * guesses run out. Its spot holds HARD MODE, which CHECK's own picture
 * covers while hard mode is on (the page itself keeps the setting).
 */
import {cellKey} from '../model/grid';
import type {Rect, Size} from './geometry';
import {MANTA_PAGE} from './page';
import type {Cell, Group, PageLayout, Shape, Zone} from './types';

/** Tile greys (chosen with the tile test, M3.0): dark = right place, light = elsewhere. */
export const TILE_GREY = {light: 0xc9, dark: 0x9d} as const;

export const WORDLE_ROWS = 6;
export const WORDLE_COLS = 5;
export const WORDLE_CELL = 230;
const GAP = 26;
const BORDER = 4;

/** Inside a square's border: where a feedback tile goes. */
export const WORDLE_TILE = WORDLE_CELL - 2 * BORDER;

/** The page version new notes get (part of the template's name). */
export const WORDLE_LAYOUT_VERSION = 3;

export const KEY_ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'] as const;
export const KEY_W = 128;
export const KEY_H = 100;
const KEY_GAP = 12;
const KEY_ROW_GAP = 14;
const KEY_BORDER = 3;
const KEY_TEXT = 44;

/** How a key looks: as printed, or shaded by CHECK. */
export type KeyState = 'unused' | 'correct' | 'present' | 'absent';

const TEXT_GREY = 0x60;
const LABEL_GREY = 0x80;
const BUTTON_FILL = 0xe6;

export interface WordleLayout {
  version: number;
  page: PageLayout;
  /** cellRects[row][col] */
  cellRects: Rect[][];
  /** Inner rect of each square, by "row-col". */
  tileRects: Record<string, Rect>;
  /** Each key's rect, by letter (none on version 1 pages). */
  keyRects: Record<string, Rect>;
  /** A small out-of-the-way area for the hairline that keeps batches non-empty. */
  anchorZone: Rect;
  /** HARD MODE (version 3): where the picture showing it on goes. */
  hardRect?: Rect;
}

/**
 * HARD MODE, off as printed or on (the picture laid over it while hard mode
 * is on): dark, like a shaded key, with no pure white (a picture's white is
 * see-through).
 */
export function hardModeShapes(r: Rect, on: boolean, scale = 1): Shape[] {
  const cx = Math.round((r.left + r.right) / 2);
  return [
    {
      kind: 'rect',
      rect: r,
      strokeWidth: Math.max(1, Math.round(4 * scale)),
      stroke: 0,
      fill: on ? TILE_GREY.dark : BUTTON_FILL,
    },
    {
      kind: 'text',
      at: {x: cx, y: Math.round(r.top + 60 * scale)},
      text: 'HARD MODE',
      size: 40,
      weight: 700,
      anchor: 'middle',
      grey: 0,
    },
    {
      kind: 'text',
      at: {x: cx, y: Math.round(r.top + 106 * scale)},
      text: on ? 'ON' : 'off',
      size: 30,
      weight: on ? 700 : 400,
      anchor: 'middle',
      grey: on ? 0 : TEXT_GREY,
    },
  ];
}

/** HARD MODE on, for the picture laid over the printed button. */
export function hardModeImageLayout(size: Size): PageLayout {
  return {
    id: 'whard-on',
    title: '',
    size,
    shapes: hardModeShapes(
      {left: 0, top: 0, right: size.width, bottom: size.height},
      true,
    ),
    cells: [],
    groups: [],
    zones: [],
    areas: {},
  };
}

/**
 * One keyboard key: border, fill and letter. Used for the printed key and,
 * at (0,0), for the picture CHECK lays over it, so the two match exactly.
 * Correct: dark grey; present: light grey; absent: the letter faded.
 */
export function keyShapes(r: Rect, letter: string, state: KeyState): Shape[] {
  const fill =
    state === 'correct'
      ? TILE_GREY.dark
      : state === 'present'
      ? TILE_GREY.light
      : 0xff;
  const h = r.bottom - r.top;
  return [
    {kind: 'rect', rect: r, strokeWidth: KEY_BORDER, stroke: 0, fill},
    {
      kind: 'text',
      at: {
        x: Math.round((r.left + r.right) / 2),
        y: Math.round(r.top + h / 2 + KEY_TEXT * 0.36),
      },
      text: letter,
      size: KEY_TEXT,
      weight: 700,
      anchor: 'middle',
      grey: state === 'absent' ? TILE_GREY.light : 0,
    },
  ];
}

/** A key on its own, for the picture laid over the printed one. */
export function keyImageLayout(
  letter: string,
  state: KeyState,
  size: Size = {width: KEY_W, height: KEY_H},
): PageLayout {
  return {
    id: `wkey-${letter}-${state}`,
    title: '',
    size,
    shapes: keyShapes(
      {left: 0, top: 0, right: size.width, bottom: size.height},
      letter,
      state,
    ),
    cells: [],
    groups: [],
    zones: [],
    areas: {},
  };
}

export function wordleLayout(
  id: string,
  title: string,
  size: Size = MANTA_PAGE,
  version: number = WORDLE_LAYOUT_VERSION,
): WordleLayout {
  const v2 = version >= 2;
  const v3 = version >= 3;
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
      size: sz,
      weight: opts.weight ?? 400,
      anchor: opts.anchor ?? 'start',
      grey: opts.grey ?? 0,
    });

  text(120, 150, title, 52, {weight: 700});
  text(
    120,
    200,
    v2
      ? 'Five letters, six guesses. Write one guess per row, then tap CHECK.'
      : 'Five letters, six guesses',
    28,
    {grey: TEXT_GREY},
  );

  if (v2) {
    // Legend: what the two greys (and a faded key) mean.
    const swatch = (x: number, fill: number, label: string) => {
      shapes.push({
        kind: 'rect',
        rect: R(x, 232, 44, 44),
        strokeWidth: u(BORDER),
        stroke: 0,
        fill,
      });
      text(x + 60, 266, label, 28);
    };
    swatch(120, TILE_GREY.dark, 'Right letter, right place');
    swatch(700, TILE_GREY.light, 'In the word, another place');
    shapes.push(
      ...keyShapes(R(1280, 228, 52, 52), 'A', 'absent').map(sh =>
        sh.kind === 'text' ? {...sh, size: 32, at: {...sh.at, y: u(266)}} : sh,
      ),
    );
    text(1348, 266, 'Faded key: not in the word', 28);
  }

  const gridW = WORDLE_COLS * WORDLE_CELL + (WORDLE_COLS - 1) * GAP;
  const left0 = Math.round((MANTA_PAGE.width - gridW) / 2);
  const top0 = v2 ? 320 : 300;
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

  const keyRects: Record<string, Rect> = {};
  if (v2) {
    KEY_ROWS.forEach((letters, k) => {
      const w = letters.length * KEY_W + (letters.length - 1) * KEY_GAP;
      const left = Math.round((MANTA_PAGE.width - w) / 2);
      const top = gridBottom + 40 + k * (KEY_H + KEY_ROW_GAP);
      [...letters].forEach((letter, i) => {
        const r = R(left + i * (KEY_W + KEY_GAP), top, KEY_W, KEY_H);
        keyRects[letter] = r;
        shapes.push(...keyShapes(r, letter, 'unused'));
      });
    });
  } else {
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
  }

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
  let hardRect: Rect | undefined;
  if (v3) {
    hardRect = R(120, 2280, 320, 130);
    shapes.push(...hardModeShapes(hardRect, false, s));
    zones.push({id: 'HARD', label: 'HARD MODE', rect: hardRect});
  } else {
    button('REVEAL', 'REVEAL', 120);
  }
  button('CHECK', 'CHECK', 1480);
  text(960, 2490, `Supernote Puzzles · ${title}`, 26, {
    anchor: 'middle',
    grey: LABEL_GREY,
  });

  return {
    version: v3 ? 3 : v2 ? 2 : 1,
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
    keyRects,
    anchorZone: R(24, 1600, 40, 40),
    ...(hardRect ? {hardRect} : {}),
  };
}
