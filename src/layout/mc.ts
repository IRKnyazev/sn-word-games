/**
 * The Minute Cryptic page (M-C.1), drawn on the device: title, setter, the
 * clue in large type with its letter count, one letter box per letter (a
 * gap between words), a spot for CHECK's tick or cross, an anagram wheel
 * (owner's request, build 1084: one grey dot per letter in a circle, to
 * write the letters at), and REVEAL, the hints and CHECK at the bottom
 * (REVEAL and CHECK where every game has them). Since version 4 each hint
 * has its own button, named by its type ("DEFINITION", …), so the owner
 * chooses which to see, as on the website.
 *
 * The boxes depend only on the word lengths, so CHECK finds them again
 * from the kept puzzle. The clue's lines are printed only.
 */
import {cellKey} from '../model/grid';
import type {Point, Rect, Size} from './geometry';
import {wrapText} from './mini';
import {MANTA_PAGE} from './probe';
import type {Cell, PageLayout, Shape, Zone} from './types';

/**
 * 1: M-C.1. 2: the anagram wheel. 3 (owner, build 1085): the title lower
 * (clear of the toolbar), the boxes right under the clue, the wheel bigger,
 * the notes just above the buttons. Versions 1 and 2 have the boxes at
 * the same spot, so a note made then is still read right. 4 (owner, build
 * 1086): one button per hint instead of HINT; the rest as 3.
 */
export const MC_LAYOUT_VERSION = 4;

/** The clue's text size (regular weight; in the glyph atlas). */
export const MC_CLUE_SIZE = 48;
const TITLE_Y = 200;
const SETTER_Y = 252;
const CLUE_LINE = 64;
const CLUE_TOP = 360;
const CLUE_MAX_LINES = 8;
/** Versions 1 and 2: the boxes' top, whatever the clue. */
const OLD_BOXES_TOP = 960;
/** From the clue's last line (its baseline) to the boxes. */
const CLUE_TO_BOXES = 60;
/** The verdict spot, under the boxes. */
const VERDICT_GAP = 50;
const VERDICT_SIZE = 160;
/** The notes, just above the buttons (baselines). */
const NOTE_Y = 2196;
const PAR_Y = 2240;
const NOTE_SIZE = 28;
const MAX_CELL = 170;
const MIN_CELL = 70;
const BORDER = 4;
const TEXT_GREY = 0x60;
const LABEL_GREY = 0x80;
const BUTTON_FILL = 0xe6;
/**
 * The wheel: between the verdict spot and the notes, with room around it
 * for a letter at each dot.
 */
const WHEEL_MAX_RADIUS = 330;
const WHEEL_LETTER_ROOM = 70;
const WHEEL_DOT = 9;
const WHEEL_GREY = 0x70;

/** HINT, between REVEAL and CHECK (nothing else prints there). */
export const MC_HINT_ZONE: Zone = {
  id: 'HINT',
  label: 'HINT',
  rect: {left: 800, top: 2280, right: 1120, bottom: 2410},
};

/**
 * Version 4: up to three hint buttons between REVEAL (ends at 440) and
 * CHECK (starts at 1480), 290 wide, about 42 apart. The middle one lies
 * inside the old HINT button, so on an older page a tap there is HINT.
 */
export const MC_HINT_ZONES: Zone[] = [482, 815, 1148].map((left, i) => ({
  id: `HINT-${i + 1}`,
  label: `HINT ${i + 1}`,
  rect: {left, top: 2280, right: left + 290, bottom: 2410},
}));

/** Which of the three spots the hints take: one in the middle, two apart. */
const HINT_SLOTS: Record<number, number[]> = {1: [1], 2: [0, 2], 3: [0, 1, 2]};

/** Bold capitals are about this many sizes wide each (Libre Franklin). */
const BOLD_CAP_EM = 0.68;
const HINT_LABEL_SIZES = [44, 38, 32, 28, 24];
const HINT_LABEL_MARGIN = 14;

/**
 * The hints' button labels: each hint's type in capitals ("DEFINITION"),
 * "HINT n" if it has none, numbered if two share a type.
 */
export function hintLabels(types: readonly string[]): string[] {
  const base = types.map((t, i) => {
    const clean = t
      .toUpperCase()
      .replace(/[^A-Z0-9 -]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return clean || `HINT ${i + 1}`;
  });
  return base.map((b, i) =>
    base.filter(o => o === b).length > 1
      ? `${b} ${base.slice(0, i + 1).filter(o => o === b).length}`
      : b,
  );
}

/** One text size for every hint label: the largest at which all fit. */
export function hintLabelSize(labels: readonly string[], width = 290): number {
  const room = width - 2 * HINT_LABEL_MARGIN;
  return (
    HINT_LABEL_SIZES.find(sz =>
      labels.every(l => l.length * BOLD_CAP_EM * sz <= room),
    ) ?? HINT_LABEL_SIZES[HINT_LABEL_SIZES.length - 1]
  );
}

/** A hint's button on a version 4 page. */
export interface HintButton {
  /** The tap zone's id ("HINT-1" …). */
  zone: string;
  /** Which hint (1-based, the feed's order). */
  hint: number;
  label: string;
}

export interface McLayout {
  version: number;
  page: PageLayout;
  /** One per letter, left to right. */
  boxes: Rect[];
  /** Where CHECK draws its tick or cross. */
  verdict: Rect;
  anchorZone: Rect;
  /**
   * Version 4 with 1–3 hints: one button per hint. Empty: one HINT button
   * that gives the next hint (older pages, or no or many hints).
   */
  hintButtons: HintButton[];
  /** The anagram wheel's dots (printed only; nothing reads there). */
  wheel: {centre: Point; radius: number; dots: Point[]};
}

/**
 * One dot per letter around a circle, the first at the top, clockwise.
 * The circle grows with the letters (radius 242 at 6, about 100 px apart
 * at 20), no bigger than `maxRadius`.
 */
export function wheelDots(
  letters: number,
  centre: Point,
  maxRadius = WHEEL_MAX_RADIUS,
): {radius: number; dots: Point[]} {
  const radius = Math.min(maxRadius, WHEEL_MAX_RADIUS, 200 + 7 * letters);
  const dots = Array.from({length: letters}, (_, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / letters;
    return {
      x: Math.round(centre.x + radius * Math.cos(a)),
      y: Math.round(centre.y + radius * Math.sin(a)),
    };
  });
  return {radius, dots};
}

export interface McPageInput {
  date: string;
  clue: string;
  words: readonly number[];
  setter: string;
  par: number | null;
  /** The hints' types, for their buttons (version 4). */
  hints?: readonly {type: string}[];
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

/**
 * The page for a puzzle. `version` is the page's layout version (from its
 * template's name): what CHECK needs from an older page (the boxes, the
 * verdict spot) is where that version printed it.
 */
export function mcLayout(
  p: McPageInput,
  title: string,
  size: Size = MANTA_PAGE,
  version: number = MC_LAYOUT_VERSION,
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

  text(120, TITLE_Y, title, 52, {weight: 700});
  if (p.setter) {
    text(120, SETTER_Y, `by ${p.setter}`, 28, {grey: TEXT_GREY});
  }

  // The clue, with its letter count on the last line.
  const count = `(${p.words.join(',')})`;
  const lines = wrapText(`${p.clue} ${count}`, MC_CLUE_SIZE, 1680).slice(
    0,
    CLUE_MAX_LINES,
  );
  lines.forEach((l, i) => text(120, CLUE_TOP + i * CLUE_LINE, l, MC_CLUE_SIZE));

  // The letter boxes, centred, a half-box gap between words, right under
  // the clue.
  const boxesTop =
    version >= 3
      ? CLUE_TOP + (lines.length - 1) * CLUE_LINE + CLUE_TO_BOXES
      : OLD_BOXES_TOP;
  const {cell, gap} = boxSize(p.words);
  const letters = p.words.reduce((a, b) => a + b, 0);
  const width = letters * cell + (p.words.length - 1) * gap;
  let x = Math.round((MANTA_PAGE.width - width) / 2);
  const boxes: Rect[] = [];
  const cells: Cell[] = [];
  p.words.forEach((n, w) => {
    for (let i = 0; i < n; i++) {
      const rect = R(x, boxesTop, cell, cell);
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
  const boxesBottom = boxesTop + cell;
  const verdictTop = boxesBottom + (version >= 3 ? VERDICT_GAP : 60);
  const verdict = R(
    MANTA_PAGE.width / 2 - VERDICT_SIZE / 2,
    verdictTop,
    VERDICT_SIZE,
    VERDICT_SIZE,
  );

  // One button per hint (version 4), or HINT.
  const hintTypes = (p.hints ?? []).map(h => h.type);
  const slots = version >= 4 ? HINT_SLOTS[hintTypes.length] ?? [] : [];
  const labels = slots.length > 0 ? hintLabels(hintTypes) : [];
  const hintButtons: HintButton[] = slots.map((slot, i) => ({
    zone: MC_HINT_ZONES[slot].id,
    hint: i + 1,
    label: labels[i],
  }));

  // The notes, just above the buttons.
  text(
    MANTA_PAGE.width / 2,
    NOTE_Y,
    hintButtons.length > 0
      ? 'Write one letter per box, then tap CHECK. Tap a hint button to see that hint.'
      : 'Write one letter per box, then tap CHECK. HINT gives the next hint.',
    NOTE_SIZE,
    {anchor: 'middle', grey: TEXT_GREY},
  );
  if (p.par !== null) {
    text(
      MANTA_PAGE.width / 2,
      PAR_Y,
      `Par ${p.par}: hints and letters revealed a solver should need.`,
      NOTE_SIZE,
      {anchor: 'middle', grey: TEXT_GREY},
    );
  }

  // The anagram wheel, in the middle of the space left.
  const spaceTop = verdictTop + VERDICT_SIZE + WHEEL_LETTER_ROOM;
  const spaceBottom = NOTE_Y - NOTE_SIZE - WHEEL_LETTER_ROOM;
  const wheelCentre = {
    x: MANTA_PAGE.width / 2,
    y: Math.round((spaceTop + spaceBottom) / 2),
  };
  const wheel = wheelDots(
    letters,
    wheelCentre,
    Math.floor((spaceBottom - spaceTop) / 2),
  );
  for (const d of wheel.dots) {
    shapes.push({
      kind: 'dot',
      at: {x: u(d.x), y: u(d.y)},
      radius: u(WHEEL_DOT),
      grey: WHEEL_GREY,
    });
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
  if (hintButtons.length > 0) {
    const sz = hintLabelSize(labels);
    for (const b of hintButtons) {
      const z = MC_HINT_ZONES.find(m => m.id === b.zone) as Zone;
      const r = R(
        z.rect.left,
        z.rect.top,
        z.rect.right - z.rect.left,
        z.rect.bottom - z.rect.top,
      );
      shapes.push({
        kind: 'rect',
        rect: r,
        strokeWidth: u(4),
        stroke: 0,
        fill: BUTTON_FILL,
      });
      text(
        (z.rect.left + z.rect.right) / 2,
        (z.rect.top + z.rect.bottom) / 2 + Math.round(0.35 * sz),
        b.label,
        sz,
        {weight: 700, anchor: 'middle'},
      );
      zones.push({id: b.zone, label: b.label, rect: r});
    }
  } else {
    button('HINT', 'HINT', MC_HINT_ZONE.rect.left);
  }
  button('CHECK', 'CHECK', 1480);
  text(960, 2490, `Supernote Puzzles · ${title}`, 26, {
    anchor: 'middle',
    grey: LABEL_GREY,
  });

  return {
    version,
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
    hintButtons,
    wheel: {
      centre: {x: u(wheelCentre.x), y: u(wheelCentre.y)},
      radius: u(wheel.radius),
      dots: wheel.dots.map(d => ({x: u(d.x), y: u(d.y)})),
    },
  };
}
