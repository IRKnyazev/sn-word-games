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
import {MANTA_PAGE} from './page';
import type {Cell, Group, PageLayout, Shape, Zone} from './types';

export interface MiniLayout {
  page: PageLayout;
  /** Square rects, [row][col]; null for blocks. */
  cellRects: (Rect | null)[][];
  /** Mark box in front of each clue, by entry id ("5A"). */
  clueBoxes: Record<string, Rect>;
  /**
   * Each clue's printed number and words (not its box), by entry id: a tap
   * there outlines the entry. On a Midi with one list at a time, both lists
   * are here and overlap; the list on show decides.
   */
  clueRects: Record<string, Rect>;
  /** A square's printed number, by cell key: a tap there shows its clues. */
  numberRects: Record<string, Rect>;
  /** Each entry's squares, first to last, by entry id. */
  entryRects: Record<string, Rect>;
  /** Where a wrong-square slash goes, by cell key ("2-3"). */
  wrongZones: Record<string, Rect>;
  /** Where a revealed-square triangle goes, by cell key. */
  revealZones: Record<string, Rect>;
  /** A small out-of-the-way area for the hairline that keeps batch updates non-empty. */
  anchorZone: Rect;
  /** Whether the clue lists end above the buttons at the size chosen. */
  cluesFit: boolean;
  /**
   * Each clue's printed lines (number and text), by entry id, where the
   * page prints every clue (the Mini, the first Midi pages): where the line
   * through a clue the owner ticked goes. A clue panel has its own.
   */
  clueLines?: Record<string, ClueLine[]>;
  /**
   * The Midi's switchable clue panel (layout version 2): the page prints
   * the Across list and the ACROSS tab as chosen; showing Down lays two
   * pictures over it (the panel, and the tabs with DOWN chosen).
   */
  cluePanel?: CluePanel;
}

export interface CluePanel {
  /**
   * 2: Across printed and Down laid over it (didn't work on the Manta: a
   * placed picture's white is see-through, so the lists overlapped; M3.6
   * device test). 3: the panel is printed empty and the list on show is
   * laid into it; the chosen tab gets a dark grey picture.
   */
  version: number;
  /** Where a list's picture goes. */
  rect: Rect;
  /** Each list, in page coordinates. */
  lists: Record<'across' | 'down', Shape[]>;
  /** The chosen look of each tab (version 3), in page coordinates. */
  tabs: Record<'across' | 'down', {rect: Rect; shapes: Shape[]}>;
  /**
   * Each clue's printed lines (number and text), by entry id, in page
   * coordinates: where the line through a clue the owner ticked goes.
   */
  clueLines: Record<string, ClueLine[]>;
  /** Version 2: the tabs' picture (DOWN chosen) and where it went. */
  tabsRect: Rect;
  downShapes: Shape[];
  downTabShapes: Shape[];
}

/** One printed line of a clue: its runs of text, left to right. */
export interface ClueLine {
  baseline: number;
  runs: {x: number; text: string; size: number; weight: 400 | 700}[];
}

/** The ACROSS and DOWN tabs between REVEAL and CHECK (Midi, layout 2). */
export const MIDI_TAB_ZONES: Zone[] = [
  {
    id: 'ACROSS',
    label: 'ACROSS',
    rect: {left: 640, top: 2280, right: 940, bottom: 2410},
  },
  {
    id: 'DOWN',
    label: 'DOWN',
    rect: {left: 980, top: 2280, right: 1280, bottom: 2410},
  },
];

/**
 * Where a solved grid's printed letter goes in its square (owner,
 * 2026-12-09: "final submissions on all games to turn into printed
 * text"): below the clue number and clear of the corner marks.
 */
export function printedLetterRect(cell: Rect): Rect {
  const s = cell.right - cell.left;
  return {
    left: cell.left + Math.round(s * 0.15),
    top: cell.top + Math.round(s * 0.22),
    right: cell.right - Math.round(s * 0.15),
    bottom: cell.bottom - Math.round(s * 0.06),
  };
}

/** A printed letter's capital height, as a share of its rect. */
export const PRINTED_LETTER_FILL = 0.6;

/**
 * A revealed square's grey letter sits this far inside printedLetterRect,
 * drawn the same size, so it is told apart from a solved square's black
 * one by where it sits: the note keeps its own copy of a picture.
 */
export const REVEALED_LETTER_INSET = 6;

/** A revealed letter's grey, as the Minute Cryptic's (the owner's ink is black). */
export const REVEALED_LETTER_GREY = 0x60;

/** Where REVEAL prints a square's letter in grey (owner, 2026-12-09). */
export function revealedLetterRect(cell: Rect): Rect {
  const r = printedLetterRect(cell);
  return {
    left: r.left + REVEALED_LETTER_INSET,
    top: r.top + REVEALED_LETTER_INSET,
    right: r.right - REVEALED_LETTER_INSET,
    bottom: r.bottom - REVEALED_LETTER_INSET,
  };
}

/** The grid's outer edge (its squares, blocks included). */
/**
 * Where a theme picture goes: the NYT board's viewBox laid over our grid,
 * square on square (its squares start at (3, 3)).
 */
export function themeRect(layout: MiniLayout, p: GridPuzzle): Rect | null {
  const o = p.overlay;
  const grid = gridRect(layout);
  if (!o || grid.right <= grid.left) {
    return null;
  }
  const k = (grid.right - grid.left) / (o.width - 6);
  const left = Math.round(grid.left - 3 * k);
  const top = Math.round(grid.top - 3 * k);
  return {
    left,
    top,
    right: Math.round(left + o.width * k),
    bottom: Math.round(top + o.height * k),
  };
}

export function gridRect(layout: MiniLayout): Rect {
  const rows = layout.cellRects;
  const any = rows.flat().find((r): r is Rect => r !== null);
  if (!any) {
    return {left: 0, top: 0, right: 0, bottom: 0};
  }
  // Squares are the same size, so a block's place follows from any square.
  const s = any.right - any.left;
  const [row, col] = (() => {
    for (let r = 0; r < rows.length; r++) {
      const c = rows[r].indexOf(any);
      if (c >= 0) {
        return [r, c];
      }
    }
    return [0, 0];
  })();
  const left = any.left - col * s;
  const top = any.top - row * s;
  return {
    left,
    top,
    right: left + s * (rows[0]?.length ?? 0),
    bottom: top + s * rows.length,
  };
}

/** New Midi pages: one list at a time (owner's request, 2026-12-05). */
export const MIDI_LAYOUT_VERSION = 3;

const PANEL_STYLES = [
  {size: 32, line: 41, gap: 9},
  {size: 28, line: 36, gap: 8},
  {size: 24, line: 31, gap: 6},
] as const;
const PANEL_LIMIT = 2240;
/** The chosen tab's fill (the Wordle's dark grey). */
const CHOSEN_TAB_GREY = 0x9d;

type PanelStyle = (typeof PANEL_STYLES)[number];

export interface PanelPlan {
  cell: number;
  styleIndex: number;
  style: PanelStyle;
  panelTop: number;
  /** Per list, its clues split into two columns. */
  lists: Record<'across' | 'down', MidiItem[][]>;
  fits: boolean;
}

const panelBox = (st: PanelStyle) => Math.min(36, st.line + st.gap - 2);

/**
 * The Midi with one list at a time (layout version 2): the grid as large
 * as fits above a panel holding the longer of the two lists in two
 * columns. Squares from the widest that fits the page (at most 170 px)
 * down to MIDI_MIN_CELL; clue text 32 or 28 px first, 24 only if needed.
 */
export function planMidiPanel(p: GridPuzzle, fixed?: MidiFixed): PanelPlan {
  const plan = (cell: number, styleIndex: number): PanelPlan => {
    const st = PANEL_STYLES[styleIndex];
    const panelTop = 250 + cell * p.height + 60;
    const textWidth = MIDI_COLUMNS[0].width - panelBox(st) - 72;
    const split = (dir: 'across' | 'down'): MidiItem[][] => {
      const items: MidiItem[] = p.entries
        .filter(x => x.direction === dir)
        .map(e => {
          const lines = wrapText(e.clue, st.size, textWidth);
          return {entry: e, lines, height: st.line * lines.length + st.gap};
        });
      const total = items.reduce((a, b) => a + b.height, 0);
      let brk = items.length;
      let best = Infinity;
      let acc = 0;
      for (let k = 1; k <= items.length; k++) {
        acc += items[k - 1].height;
        const taller = Math.max(acc, total - acc);
        if (taller < best) {
          best = taller;
          brk = k;
        }
      }
      return [items.slice(0, brk), items.slice(brk)];
    };
    const lists = {across: split('across'), down: split('down')};
    const tallest = Math.max(
      ...[...lists.across, ...lists.down].map(col =>
        col.reduce((a, b) => a + b.height, 0),
      ),
    );
    return {
      cell,
      styleIndex,
      style: st,
      panelTop,
      lists,
      fits: panelTop + 70 + tallest <= PANEL_LIMIT,
    };
  };
  if (
    fixed &&
    Number.isInteger(fixed.style) &&
    fixed.style >= 0 &&
    fixed.style < PANEL_STYLES.length &&
    fixed.cell >= 40 &&
    fixed.cell <= 300
  ) {
    return plan(fixed.cell, fixed.style);
  }
  const start = Math.min(170, Math.floor(1680 / p.width));
  if (start < MIDI_MIN_CELL) {
    return {...plan(start, PANEL_STYLES.length - 1), fits: false};
  }
  // Readable text first (32 or 28 px), the smallest only if nothing fits.
  for (const styles of [[0, 1], [2]]) {
    for (let cell = start; cell >= MIDI_MIN_CELL; cell -= 5) {
      for (const i of styles) {
        const pl = plan(cell, i);
        if (pl.fits) {
          return pl;
        }
      }
    }
  }
  return plan(MIDI_MIN_CELL, PANEL_STYLES.length - 1);
}

/** A circled square's ring and a grey square's fill (NYT cell types 2, 3). */
const RING_GREY = 0x50;
const SHADED_GREY = 0xd8;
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
  /** 1: all clues on the page; 2: one list at a time (default for new). */
  version?: number;
  cell: number;
  style: number;
}

export function midiTag(
  pl: Pick<MidiPlan, 'cell' | 'styleIndex'>,
  version = 1,
): string {
  return `L${version}c${pl.cell}s${pl.styleIndex}`;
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
  // The theme, where there is one (owner, build 1115: every Midi has one).
  text(
    120,
    200,
    p.theme ? `Theme: ${p.theme} · by ${p.byline}` : `by ${p.byline}`,
    28,
    {grey: TEXT_GREY},
  );

  // Grid, centred. Writing stays well above 85% of the page height. The
  // Midi's squares are sized with its clues (planMidi).
  const midiVersion =
    p.kind === 'midi' ? midiFixed?.version ?? MIDI_LAYOUT_VERSION : 0;
  const panel = midiVersion >= 2 ? planMidiPanel(p, midiFixed) : null;
  const midi = midiVersion === 1 ? planMidi(p, midiFixed) : null;
  // The daily Crossword: the grid as big as fits; its clues on their own
  // pages (owner's choice, 2026-12-13; see layout/clues.ts).
  const daily = p.kind === 'daily';
  const cell = panel
    ? panel.cell
    : midi
    ? midi.cell
    : daily
    ? dailyCell(p)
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
  const circled = new Set(p.circled ?? []);
  const shaded = new Set(p.shaded ?? []);
  const numberRects: Record<string, Rect> = {};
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
      const key = cellKey({row: r, col: c});
      // A grey square under its frame, a circle over it (under the number).
      if (shaded.has(key)) {
        fill(rect, SHADED_GREY);
      }
      box(rect, 4);
      if (circled.has(key)) {
        const width = Math.max(2, Math.round(cell / 40));
        shapes.push({
          kind: 'ring',
          at: {
            x: (rect.left + rect.right) / 2,
            y: (rect.top + rect.bottom) / 2,
          },
          radius: u(cell / 2 - 4 - width / 2),
          width: Math.max(1, u(width)),
          grey: RING_GREY,
        });
      }
      if (p.numbers[r][c] > 0) {
        const digits = String(p.numbers[r][c]).length;
        // The number and a margin for the pen, within the square's corner.
        const numSize = daily ? dailyNumberSize(cell) : 24;
        const [nw, nh] = daily
          ? [
              Math.max(36, 12 + digits * Math.round(numSize * 0.62)),
              numSize + 16,
            ]
          : midi || panel
          ? [Math.max(44, 18 + digits * 15), 44]
          : [Math.max(56, 24 + digits * 21), 60];
        numberRects[key] = R(
          left,
          top,
          Math.min(nw, cell / 2),
          Math.min(nh, cell / 2),
        );
        if (daily) {
          text(left + 6, top + numSize + 3, String(p.numbers[r][c]), numSize, {
            weight: 700,
          });
        } else if (midi || panel) {
          text(left + 7, top + 29, String(p.numbers[r][c]), 24, {weight: 700});
        } else {
          text(left + 10, top + 38, String(p.numbers[r][c]), 32, {
            weight: 700,
          });
        }
      }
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
  const entryRects: Record<string, Rect> = {};
  for (const e of p.entries) {
    const a = e.cells[0];
    const b = e.cells[e.cells.length - 1];
    const first = a ? cellRects[a.row]?.[a.col] : null;
    const last = b ? cellRects[b.row]?.[b.col] : null;
    if (first && last) {
      entryRects[e.id] = {
        left: Math.min(first.left, last.left),
        top: Math.min(first.top, last.top),
        right: Math.max(first.right, last.right),
        bottom: Math.max(first.bottom, last.bottom),
      };
    }
  }

  const clueBoxes: Record<string, Rect> = {};
  const clueLines: Record<string, ClueLine[]> = {};
  /** Where the page itself prints every clue (no panel): their lines. */
  const printedLines: Record<string, ClueLine[]> = {};
  const clueRects: Record<string, Rect> = {};
  /**
   * A clue's tap area: from just past its box to the end of its longest
   * line (estimated as wrapText does), over the whole height of its item.
   */
  const clueTap = (
    textLeft: number,
    fromX: number,
    lines: readonly string[],
    textSize: number,
    colRight: number,
    top: number,
    height: number,
  ): Rect => {
    const longest = Math.max(0, ...lines.map(l => l.length));
    const right = Math.min(colRight, textLeft + longest * textSize * 0.55 + 16);
    return R(fromX, top, right - fromX, height);
  };
  let cluesFit: boolean;
  let cluePanel: CluePanel | undefined;
  if (panel) {
    // One list at a time: Across printed, Down laid over it on request.
    const st = panel.style;
    const b = panelBox(st);
    const listShapes = (dir: 'across' | 'down'): Shape[] => {
      const out: Shape[] = [];
      const t = (
        x: number,
        y: number,
        str: string,
        sz: number,
        weight: 400 | 700,
      ) =>
        out.push({
          kind: 'text',
          at: {x: u(x), y: u(y)},
          text: str,
          size: u(sz),
          weight,
          anchor: 'start',
          grey: 0,
        });
      t(
        120,
        panel.panelTop + 40,
        dir === 'across' ? 'Across' : 'Down',
        38,
        700,
      );
      panel.lists[dir].forEach((items, k) => {
        const {x} = MIDI_COLUMNS[k];
        let y = panel.panelTop + 70;
        for (const it of items) {
          if (it.entry && it.lines) {
            const r = R(x, y + 2, b, b);
            out.push({
              kind: 'rect',
              rect: r,
              strokeWidth: Math.max(1, u(2)),
              stroke: 0,
            });
            clueBoxes[it.entry.id] = r;
            clueRects[it.entry.id] = clueTap(
              x + b + 62,
              x + b + 6,
              it.lines,
              st.size,
              x + MIDI_COLUMNS[k].width,
              y,
              it.height,
            );
            const num = String(it.entry.number);
            t(x + b + 14, y + st.size, num, st.size, 700);
            it.lines.forEach((line, i) =>
              t(x + b + 62, y + st.size + i * st.line, line, st.size, 400),
            );
            clueLines[it.entry.id] = it.lines.map((line, i) => ({
              baseline: u(y + st.size + i * st.line),
              runs: [
                ...(i === 0
                  ? [
                      {
                        x: u(x + b + 14),
                        text: num,
                        size: u(st.size),
                        weight: 700 as const,
                      },
                    ]
                  : []),
                {
                  x: u(x + b + 62),
                  text: line,
                  size: u(st.size),
                  weight: 400 as const,
                },
              ],
            }));
          }
          y += it.height;
        }
      });
      return out;
    };
    const tabShapes = (chosen: 'ACROSS' | 'DOWN' | 'NONE'): Shape[] =>
      MIDI_TAB_ZONES.flatMap(z => {
        const on = z.id === chosen;
        const r = R(
          z.rect.left,
          z.rect.top,
          z.rect.right - z.rect.left,
          z.rect.bottom - z.rect.top,
        );
        return [
          {
            kind: 'rect',
            rect: r,
            strokeWidth: Math.max(1, u(4)),
            stroke: 0,
            fill: on ? 0 : 0xff,
          },
          {
            kind: 'text',
            at: {x: u((z.rect.left + z.rect.right) / 2), y: u(2360)},
            text: z.label,
            size: u(40),
            weight: 700,
            anchor: 'middle',
            grey: on ? 0xff : 0,
          },
        ] as Shape[];
      });
    const across = listShapes('across');
    const downShapes = listShapes('down');
    // The chosen tab (version 3): dark grey with black text, no white, as
    // a placed picture's white is see-through.
    const chosenTab = (id: 'ACROSS' | 'DOWN') => {
      const z = MIDI_TAB_ZONES.find(t => t.id === id) as Zone;
      const r = R(
        z.rect.left,
        z.rect.top,
        z.rect.right - z.rect.left,
        z.rect.bottom - z.rect.top,
      );
      return {
        rect: r,
        shapes: [
          {
            kind: 'rect',
            rect: r,
            strokeWidth: Math.max(1, u(4)),
            stroke: 0,
            fill: CHOSEN_TAB_GREY,
          },
          {
            kind: 'text',
            at: {x: u((z.rect.left + z.rect.right) / 2), y: u(2360)},
            text: z.label,
            size: u(40),
            weight: 700,
            anchor: 'middle',
            grey: 0,
          },
        ] as Shape[],
      };
    };
    if (midiVersion === 2) {
      shapes.push(...across, ...tabShapes('ACROSS'));
    } else {
      // Version 3: an empty panel; both tabs printed as not chosen.
      shapes.push(...tabShapes('NONE'));
    }
    cluePanel = {
      version: midiVersion,
      rect: R(100, panel.panelTop, 1720, PANEL_LIMIT + 10 - panel.panelTop),
      lists: {across, down: downShapes},
      tabs: {across: chosenTab('ACROSS'), down: chosenTab('DOWN')},
      clueLines,
      tabsRect: R(640, 2280, 640, 130),
      downShapes,
      downTabShapes: tabShapes('DOWN'),
    };
    cluesFit = panel.fits;
  } else if (midi) {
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
          clueRects[it.entry.id] = clueTap(
            x + b + 62,
            x + b + 6,
            it.lines,
            st.size,
            x + MIDI_COLUMNS[k].width,
            y,
            it.height,
          );
          text(x + b + 14, y + st.size, String(it.entry.number), st.size, {
            weight: 700,
          });
          it.lines.forEach((line, i) =>
            text(x + b + 62, y + st.size + i * st.line, line, st.size),
          );
          printedLines[it.entry.id] = clueLinesAt(
            u,
            x + b + 14,
            x + b + 62,
            y + st.size,
            st.line,
            String(it.entry.number),
            it.lines,
            st.size,
          );
        }
        y += it.height;
      }
    });
    cluesFit = midi.fits;
  } else if (daily) {
    // The clues are on the pages after this one.
    text(
      960,
      gridTop + gridH + 80,
      "The clues are on the next page. Tap a square's number to see its clues here.",
      26,
      {anchor: 'middle', grey: TEXT_GREY},
    );
    cluesFit = true;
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
        printedLines[e.id] = clueLinesAt(
          u,
          x + 70,
          x + 120,
          y,
          fit.line,
          String(e.number),
          lines,
          fit.size,
        );
        // Items tile: half the gap above and below each.
        clueRects[e.id] = clueTap(
          x + 120,
          x + 56,
          lines,
          fit.size,
          x + width,
          y - fit.size - fit.gap / 2,
          fit.line * lines.length + fit.gap,
        );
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
    clueRects,
    numberRects,
    entryRects,
    wrongZones,
    revealZones,
    anchorZone: R(24, 1600, 40, 40),
    cluesFit,
    // The Crossword's grid page prints no clues (no lines to tick).
    ...(cluePanel ? {cluePanel} : daily ? {} : {clueLines: printedLines}),
  };
}

/** The widest a Crossword's grid may be (writing stays above 2176 px). */
export const DAILY_GRID = 1720;

/** A Crossword's square size: 114 px for 15×15, 81 px for Sunday's 21×21. */
export function dailyCell(p: GridPuzzle): number {
  return Math.min(130, Math.floor(DAILY_GRID / Math.max(p.width, p.height)));
}

/** Its square numbers: 24 px, 20 px in squares under 100 px. */
export function dailyNumberSize(cell: number): 20 | 24 {
  return cell < 100 ? 20 : 24;
}

/** A printed clue's lines: its number on the first, then its words. */
function clueLinesAt(
  u: (n: number) => number,
  numberX: number,
  textX: number,
  baseline: number,
  step: number,
  num: string,
  lines: readonly string[],
  size: number,
): ClueLine[] {
  return lines.map((line, i) => ({
    baseline: u(baseline + i * step),
    runs: [
      ...(i === 0
        ? [{x: u(numberX), text: num, size: u(size), weight: 700 as const}]
        : []),
      {x: u(textX), text: line, size: u(size), weight: 400 as const},
    ],
  }));
}

/**
 * One of a page's overlay pictures on its own, at (0,0): the shapes that
 * fall in `rect`, moved, on white. Drawn on the device and laid over the
 * printed page (see CluePanel).
 */
export function overlayLayout(
  shapes: readonly Shape[],
  rect: Rect,
): PageLayout {
  const dx = -rect.left;
  const dy = -rect.top;
  const moved = shapes.map((sh): Shape => {
    switch (sh.kind) {
      case 'rect':
        return {
          ...sh,
          rect: {
            left: sh.rect.left + dx,
            top: sh.rect.top + dy,
            right: sh.rect.right + dx,
            bottom: sh.rect.bottom + dy,
          },
        };
      case 'line':
        return {
          ...sh,
          from: {x: sh.from.x + dx, y: sh.from.y + dy},
          to: {x: sh.to.x + dx, y: sh.to.y + dy},
        };
      case 'text':
      case 'dot':
      case 'ring':
        return {...sh, at: {x: sh.at.x + dx, y: sh.at.y + dy}};
    }
  });
  const width = rect.right - rect.left;
  const height = rect.bottom - rect.top;
  return {
    id: 'overlay',
    title: '',
    size: {width, height},
    shapes: [
      {
        kind: 'rect',
        rect: {left: 0, top: 0, right: width, bottom: height},
        fill: 0xff,
      },
      ...moved,
    ],
    cells: [],
    groups: [],
    zones: [],
    areas: {},
  };
}

/** Whether a puzzle's clue lists end above the printed buttons. */
export function miniCluesFit(p: GridPuzzle, size: Size = MANTA_PAGE): boolean {
  return miniLayout(p, size).cluesFit;
}
