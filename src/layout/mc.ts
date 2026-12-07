/**
 * The Minute Cryptic page (M-C.1), drawn on the device: title, setter, the
 * clue in large type with its letter count, one letter box per letter (a
 * gap between words), a spot for CHECK's tick or cross, and REVEAL, HINT
 * and CHECK at the bottom (REVEAL and CHECK where every game has them).
 *
 * The boxes depend only on the word lengths, so CHECK finds them again
 * from the kept puzzle. The clue's lines are printed only.
 */
import {cellKey} from '../model/grid';
import type {Rect, Size} from './geometry';
import {wrapText} from './mini';
import {MANTA_PAGE} from './probe';
import type {Cell, PageLayout, Shape, Zone} from './types';

export const MC_LAYOUT_VERSION = 1;

/** The clue's text size (regular weight; in the glyph atlas). */
export const MC_CLUE_SIZE = 48;
const CLUE_LINE = 64;
const CLUE_TOP = 360;
const CLUE_MAX_LINES = 8;
const BOXES_TOP = 960;
const MAX_CELL = 170;
const MIN_CELL = 70;
const BORDER = 4;
const TEXT_GREY = 0x60;
const LABEL_GREY = 0x80;
const BUTTON_FILL = 0xe6;

/** HINT, between REVEAL and CHECK (nothing else prints there). */
export const MC_HINT_ZONE: Zone = {
  id: 'HINT',
  label: 'HINT',
  rect: {left: 800, top: 2280, right: 1120, bottom: 2410},
};

export interface McLayout {
  version: number;
  page: PageLayout;
  /** One per letter, left to right. */
  boxes: Rect[];
  /** Where CHECK draws its tick or cross. */
  verdict: Rect;
  anchorZone: Rect;
}

export interface McPageInput {
  date: string;
  clue: string;
  words: readonly number[];
  setter: string;
  par: number | null;
}

/** Box size and the gap between words, for these word lengths. */
export function boxSize(words: readonly number[]): {cell: number; gap: number} {
  const letters = words.reduce((a, b) => a + b, 0);
  const gaps = Math.max(0, words.length - 1);
  const cell = Math.max(
    MIN_CELL,
    Math.min(MAX_CELL, Math.floor(1680 / (letters + 0.5 * gaps))),
  );
  return {cell, gap: Math.round(cell / 2)};
}

export function mcLayout(
  p: McPageInput,
  title: string,
  size: Size = MANTA_PAGE,
): McLayout {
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
  if (p.setter) {
    text(120, 205, `by ${p.setter}`, 28, {grey: TEXT_GREY});
  }

  // The clue, with its letter count on the last line.
  const count = `(${p.words.join(',')})`;
  const lines = wrapText(`${p.clue} ${count}`, MC_CLUE_SIZE, 1680).slice(
    0,
    CLUE_MAX_LINES,
  );
  lines.forEach((l, i) => text(120, CLUE_TOP + i * CLUE_LINE, l, MC_CLUE_SIZE));

  // The letter boxes, centred, a half-box gap between words.
  const {cell, gap} = boxSize(p.words);
  const letters = p.words.reduce((a, b) => a + b, 0);
  const width = letters * cell + (p.words.length - 1) * gap;
  let x = Math.round((MANTA_PAGE.width - width) / 2);
  const boxes: Rect[] = [];
  const cells: Cell[] = [];
  p.words.forEach((n, w) => {
    for (let i = 0; i < n; i++) {
      const rect = R(x, BOXES_TOP, cell, cell);
      shapes.push({kind: 'rect', rect, strokeWidth: u(BORDER), stroke: 0});
      cells.push({
        id: cellKey({row: 0, col: boxes.length}),
        kind: 'letter',
        rect,
      });
      boxes.push(rect);
      x += cell;
    }
    if (w < p.words.length - 1) {
      x += gap;
    }
  });
  const boxesBottom = BOXES_TOP + cell;
  const verdict = R(MANTA_PAGE.width / 2 - 80, boxesBottom + 60, 160, 160);
  text(
    MANTA_PAGE.width / 2,
    boxesBottom + 330,
    'Write one letter per box, then tap CHECK. HINT gives the next hint.',
    28,
    {anchor: 'middle', grey: TEXT_GREY},
  );
  if (p.par !== null) {
    text(
      MANTA_PAGE.width / 2,
      boxesBottom + 380,
      `Par ${p.par}: hints and letters revealed a solver should need.`,
      28,
      {anchor: 'middle', grey: TEXT_GREY},
    );
  }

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
  button('HINT', 'HINT', MC_HINT_ZONE.rect.left);
  button('CHECK', 'CHECK', 1480);
  text(960, 2490, `Supernote Puzzles · ${title}`, 26, {
    anchor: 'middle',
    grey: LABEL_GREY,
  });

  return {
    version: MC_LAYOUT_VERSION,
    page: {
      id: `mc-${p.date}`,
      title,
      size,
      shapes,
      cells,
      groups: [
        {
          id: 'answer',
          level: 'word',
          label: 'Answer',
          cellIds: cells.map(c => c.id),
        },
      ],
      zones,
      areas: {},
    },
    boxes,
    verdict,
    anchorZone: R(24, 1600, 40, 40),
  };
}
