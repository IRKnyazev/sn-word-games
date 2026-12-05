/**
 * Layout of a Mini page: grid, clue list with a mark box per clue, CHECK and
 * REVEAL buttons, and the zones where feedback marks go. The same layout
 * prints the template, maps strokes to squares, places marks and finds them
 * again for replacement.
 *
 * Designed in Manta pixels (1920×2560) and scaled for other page sizes.
 * Owner's choices: 4 px grid lines (M0 re-run); small bold clue numbers.
 */
import type {GridPuzzle} from '../model/grid';
import {cellKey} from '../model/grid';
import type {Rect, Size} from './geometry';
import {MANTA_PAGE} from './probe';
import type {Cell, Group, PageLayout, Shape, Zone} from './types';

export interface MiniLayout {
  page: PageLayout;
  /** Square rects, [row][col]; null for blocks. */
  cellRects: (Rect | null)[][];
  /** Mark box in front of each clue, by entry id ("5A"). */
  clueBoxes: Record<string, Rect>;
  /** Where a wrong-square slash goes, by cell key ("2-3"). */
  wrongZones: Record<string, Rect>;
  /** Where a revealed-square triangle goes, by cell key. */
  revealZones: Record<string, Rect>;
  /** A small out-of-the-way area for the hairline that keeps batch updates non-empty. */
  anchorZone: Rect;
  /** Whether the clue lists end above the buttons at the size chosen. */
  cluesFit: boolean;
}

const TEXT_GREY = 0x60;
const LABEL_GREY = 0x80;
const BUTTON_FILL = 0xe6;

/** Rough text width for Libre Franklin, for wrapping clues (em ≈ 0.52 × size). */
export function wrapText(
  text: string,
  size: number,
  maxWidth: number,
): string[] {
  const maxChars = Math.max(8, Math.floor(maxWidth / (size * 0.52)));
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (next.length > maxChars && line) {
      lines.push(line);
      line = w;
    } else {
      line = next;
    }
  }
  if (line) {
    lines.push(line);
  }
  return lines;
}

/** The Midi's clue styles, largest first (sizes the glyph atlas has). */
const MIDI_STYLES = [
  {size: 28, line: 35, gap: 9},
  {size: 24, line: 30, gap: 7},
  {size: 24, line: 28, gap: 4},
] as const;
/** The Midi's squares shrink in 5 px steps, never below this (about 8.5 mm). */
export const MIDI_MIN_CELL = 100;
const MIDI_CLUE_LIMIT = 2240;
const MIDI_COLUMNS = [
  {x: 120, width: 820},
  {x: 1000, width: 800},
] as const;

type MidiStyle = (typeof MIDI_STYLES)[number];

interface MidiItem {
  heading?: string;
  entry?: GridPuzzle['entries'][number];
  lines?: string[];
  height: number;
}

export interface MidiPlan {
  cell: number;
  style: MidiStyle;
  /** Index into MIDI_STYLES (recorded in the template's name). */
  styleIndex: number;
  clueTop: number;
  /** Items per column: headings and clues, Across then Down. */
  columns: MidiItem[][];
  fits: boolean;
}

/** Tick boxes at least 30 px where the spacing allows (review: legibility). */
const midiBox = (st: MidiStyle) => Math.min(32, st.line + st.gap - 2);

/**
 * A printed Midi's layout, as recorded in its template's name: the square
 * size and clue style depend on the clue text, so CHECK must not work them
 * out again (a later build, or a corrected clue in a feed downloaded again,
 * would shift the squares). "L1" is this layout's version.
 */
export interface MidiFixed {
  cell: number;
  style: number;
}

export function midiTag(pl: Pick<MidiPlan, 'cell' | 'styleIndex'>): string {
  return `L1c${pl.cell}s${pl.styleIndex}`;
}

/**
 * The Midi on one page (owner's choice, 2026-12-05): the largest square
 * size, from the Mini's rule down to MIDI_MIN_CELL in 5 px steps, and the
 * largest clue style at which Across then Down, flowing through two
 * columns, end above the buttons. Deterministic, so CHECK finds the same
 * layout as the printed page.
 */
export function planMidi(p: GridPuzzle, fixed?: MidiFixed): MidiPlan {
  const plan = (cell: number, styleIndex: number): MidiPlan => {
    const st = MIDI_STYLES[styleIndex];
    const clueTop = 250 + cell * p.height + 70;
    const textWidth = MIDI_COLUMNS[0].width - midiBox(st) - 72;
    const items: MidiItem[] = [];
    for (const [heading, dir] of [
      ['Across', 'across'],
      ['Down', 'down'],
    ] as const) {
      items.push({heading, height: 60});
      for (const e of p.entries.filter(x => x.direction === dir)) {
        const lines = wrapText(e.clue, st.size, textWidth);
        items.push({entry: e, lines, height: st.line * lines.length + st.gap});
      }
    }
    // The split that makes the taller column shortest; a heading starts its
    // column, never ends one.
    const total = items.reduce((a, b) => a + b.height, 0);
    let brk = items.length;
    let best = Infinity;
    let acc = 0;
    for (let k = 1; k < items.length; k++) {
      acc += items[k - 1].height;
      if (items[k - 1].heading) {
        continue;
      }
      const taller = Math.max(acc, total - acc);
      if (taller < best) {
        best = taller;
        brk = k;
      }
    }
    const columns = [items.slice(0, brk), items.slice(brk)];
    const bottom =
      clueTop +
      Math.max(...columns.map(col => col.reduce((a, b) => a + b.height, 0)));
    return {
      cell,
      style: st,
      styleIndex,
      clueTop,
      columns,
      fits: bottom <= MIDI_CLUE_LIMIT,
    };
  };
  if (
    fixed &&
    Number.isInteger(fixed.style) &&
    fixed.style >= 0 &&
    fixed.style < MIDI_STYLES.length &&
    fixed.cell >= 40 &&
    fixed.cell <= 300
  ) {
    return plan(fixed.cell, fixed.style);
  }
  const start = Math.floor(1300 / Math.max(p.width, p.height));
  const smallest = MIDI_STYLES.length - 1;
  if (start < MIDI_MIN_CELL) {
    // Too big for squares of the minimum size: refused (Today's Midi).
    return {...plan(start, smallest), fits: false};
  }
  for (let cell = start; cell >= MIDI_MIN_CELL; cell -= 5) {
    for (let i = 0; i < MIDI_STYLES.length; i++) {
      const pl = plan(cell, i);
      if (pl.fits) {
        return pl;
      }
    }
  }
  return plan(MIDI_MIN_CELL, smallest);
}

export function miniLayout(
  p: GridPuzzle,
  size: Size = MANTA_PAGE,
  midiFixed?: MidiFixed,
): MiniLayout {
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
    opts: {
      weight?: 400 | 600 | 700;
      anchor?: 'start' | 'middle' | 'end';
      grey?: number;
    } = {},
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
  const box = (r: Rect, w: number, fill?: number) =>
    shapes.push({
      kind: 'rect',
      rect: r,
      strokeWidth: Math.max(1, u(w)),
      stroke: 0,
      fill,
    });
  const fill = (r: Rect, grey: number) =>
    shapes.push({kind: 'rect', rect: r, strokeWidth: 0, fill: grey});

  // Header.
  text(120, 150, p.title, 52, {weight: 700});
  text(120, 200, `by ${p.byline}`, 28, {grey: TEXT_GREY});

  // Grid, centred. Writing stays well above 85% of the page height. The
  // Midi's squares are sized with its clues (planMidi).
  const midi = p.kind === 'midi' ? planMidi(p, midiFixed) : null;
  const cell = midi
    ? midi.cell
    : Math.floor(1300 / Math.max(p.width, p.height));
  const gridW = cell * p.width;
  const gridH = cell * p.height;
  const gridLeft = Math.round((MANTA_PAGE.width - gridW) / 2);
  const gridTop = 250;
  const cells: Cell[] = [];
  const cellRects: (Rect | null)[][] = [];
  const wrongZones: Record<string, Rect> = {};
  const revealZones: Record<string, Rect> = {};
  const corner = Math.round(cell * 0.3);
  for (let r = 0; r < p.height; r++) {
    const row: (Rect | null)[] = [];
    for (let c = 0; c < p.width; c++) {
      const left = gridLeft + c * cell;
      const top = gridTop + r * cell;
      const rect = R(left, top, cell, cell);
      if (p.blocks[r][c]) {
        fill(rect, 0);
        row.push(null);
        continue;
      }
      box(rect, 4);
      if (p.numbers[r][c] > 0) {
        if (midi) {
          text(left + 7, top + 29, String(p.numbers[r][c]), 24, {weight: 700});
        } else {
          text(left + 10, top + 38, String(p.numbers[r][c]), 32, {
            weight: 700,
          });
        }
      }
      const key = cellKey({row: r, col: c});
      cells.push({id: key, kind: 'letter', rect, expected: p.solution[r][c]});
      wrongZones[key] = R(left + cell - corner, top, corner, corner);
      revealZones[key] = R(
        left + cell - corner,
        top + cell - corner,
        corner,
        corner,
      );
      row.push(rect);
    }
    cellRects.push(row);
  }
  box(R(gridLeft, gridTop, gridW, gridH), 6);

  const clueBoxes: Record<string, Rect> = {};
  let cluesFit: boolean;
  if (midi) {
    // Across then Down, flowing through two columns.
    const st = midi.style;
    const b = midiBox(st);
    midi.columns.forEach((items, k) => {
      const {x} = MIDI_COLUMNS[k];
      let y = midi.clueTop;
      for (const it of items) {
        if (it.heading) {
          text(x, y + 40, it.heading, 38, {weight: 700});
        } else if (it.entry && it.lines) {
          const r = R(x, y + 2, b, b);
          box(r, 2);
          clueBoxes[it.entry.id] = r;
          text(x + b + 14, y + st.size, String(it.entry.number), st.size, {
            weight: 700,
          });
          it.lines.forEach((line, i) =>
            text(x + b + 62, y + st.size + i * st.line, line, st.size),
          );
        }
        y += it.height;
      }
    });
    cluesFit = midi.fits;
  } else {
    // Clues: Across on the left, Down on the right, each with a mark box.
    const clueTop = gridTop + gridH + 90;
    const columns: [string, 'across' | 'down', number, number][] = [
      ['Across', 'across', 120, 820],
      ['Down', 'down', 1000, 800],
    ];
    // The largest clue size whose lists end above the buttons (a 7×7 Mini has
    // more clues). The sample fits at 32. Deterministic, so CHECK computes the
    // same layout as the printed page.
    const CLUE_LIMIT = 2240;
    const sizes = [
      {size: 32, line: 42, gap: 24},
      {size: 28, line: 37, gap: 20},
      {size: 24, line: 32, gap: 16},
    ];
    const listBottom = (sz: {size: number; line: number; gap: number}) =>
      Math.max(
        ...columns.map(([, direction, , width]) =>
          p.entries
            .filter(en => en.direction === direction)
            .reduce(
              (y, e) =>
                y +
                sz.line * wrapText(e.clue, sz.size, width - 130).length +
                sz.gap,
              clueTop + 70,
            ),
        ),
      );
    // When nothing fits, the smallest size is used; Today's Mini refuses such a
    // puzzle first (miniCluesFit), so this only guards odd inputs.
    const fit = sizes.find(sz => listBottom(sz) <= CLUE_LIMIT) ?? sizes[2];
    for (const [title, direction, x, width] of columns) {
      text(x, clueTop, title, 38, {weight: 700});
      let y = clueTop + 70;
      for (const e of p.entries.filter(en => en.direction === direction)) {
        const b = R(x, y - 40, 48, 48);
        box(b, 2);
        clueBoxes[e.id] = b;
        text(x + 70, y, String(e.number), fit.size, {weight: 700});
        const lines = wrapText(e.clue, fit.size, width - 130);
        lines.forEach((line, i) =>
          text(x + 120, y + i * fit.line, line, fit.size),
        );
        y += fit.line * lines.length + fit.gap;
      }
    }
    cluesFit = listBottom(fit) <= CLUE_LIMIT;
  }

  // Buttons and footer.
  const zones: Zone[] = [];
  const button = (id: string, label: string, left: number) => {
    const r = R(left, 2280, 320, 130);
    box(r, 4, BUTTON_FILL);
    text(left + 160, 2360, label, 44, {weight: 700, anchor: 'middle'});
    zones.push({id, label, rect: r});
  };
  button('REVEAL', 'REVEAL', 120);
  button('CHECK', 'CHECK', 1480);
  text(960, 2490, `Supernote Puzzles · ${p.title}`, 26, {
    anchor: 'middle',
    grey: LABEL_GREY,
  });

  const groups: Group[] = p.entries.map(e => ({
    id: e.id,
    level: 'word',
    label: `${e.id} ${e.clue}`,
    cellIds: e.cells.map(cellKey),
  }));

  return {
    page: {
      id: `mini-${p.id}`,
      title: p.title,
      size,
      shapes,
      cells,
      groups,
      zones,
      areas: {},
    },
    cellRects,
    clueBoxes,
    wrongZones,
    revealZones,
    anchorZone: R(24, 1600, 40, 40),
    cluesFit,
  };
}

/** Whether a puzzle's clue lists end above the printed buttons. */
export function miniCluesFit(p: GridPuzzle, size: Size = MANTA_PAGE): boolean {
  return miniLayout(p, size).cluesFit;
}
