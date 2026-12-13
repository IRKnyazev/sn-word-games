/**
 * The daily Crossword's clue pages (owner, 2026-12-13: "grid page + clue
 * page"): Across then Down, flowing through three columns a page, a box in
 * front of each clue for the owner's pen tick. A weekday's 70-odd clues
 * fill one page; Sunday's 140 take two. Pages added after the grid page;
 * the plugin reads nothing on them (ticks stay as ink).
 *
 * Designed in Manta pixels (1920×2560), scaled for other page sizes.
 */
import type {GridPuzzle} from '../model/grid';
import type {Rect, Size} from './geometry';
import {wrapText} from './mini';
import {MANTA_PAGE} from './page';
import type {PageLayout, Shape} from './types';

/** Clue styles, largest first (sizes the glyph atlas has, 400 and 700). */
export const CLUE_PAGE_STYLES = [
  {size: 32, line: 40, gap: 14},
  {size: 28, line: 35, gap: 12},
  {size: 24, line: 30, gap: 10},
] as const;

type Style = (typeof CLUE_PAGE_STYLES)[number];

const COLUMNS = [100, 693, 1286];
const COLUMN_WIDTH = 560;
const TOP = 190;
const BOTTOM = 2440;
const HEADING = 64;
const BOX = 28;
const TEXT_GREY = 0x60;
const LABEL_GREY = 0x80;

interface Item {
  heading?: string;
  number?: number;
  lines?: string[];
  height: number;
}

/** Where each item goes: page, column, top. */
interface Placed {
  item: Item;
  page: number;
  x: number;
  y: number;
}

const numberWidth = (st: Style) => Math.round(st.size * 1.9);

function items(p: GridPuzzle, st: Style): Item[] {
  const wrapAt = COLUMN_WIDTH - BOX - 10 - numberWidth(st);
  const out: Item[] = [];
  for (const [dir, heading] of [
    ['across', 'Across'],
    ['down', 'Down'],
  ] as const) {
    out.push({heading, height: HEADING});
    for (const e of p.entries.filter(en => en.direction === dir)) {
      const lines = wrapText(e.clue, st.size, wrapAt);
      out.push({
        number: e.number,
        lines,
        height: st.line * Math.max(1, lines.length) + st.gap,
      });
    }
  }
  return out;
}

/** Flows the items down the columns, page after page. */
function place(list: Item[]): {placed: Placed[]; pages: number} {
  const placed: Placed[] = [];
  let page = 0;
  let col = 0;
  let y = TOP;
  const next = () => {
    col += 1;
    if (col === COLUMNS.length) {
      col = 0;
      page += 1;
    }
    y = TOP;
  };
  list.forEach((item, i) => {
    // A heading stays with its first clue.
    const need =
      item.heading && list[i + 1]
        ? item.height + list[i + 1].height
        : item.height;
    if (y + need > BOTTOM && y > TOP) {
      next();
    }
    placed.push({item, page, x: COLUMNS[col], y});
    y += item.height;
  });
  return {placed, pages: page + 1};
}

export interface CluePlan {
  style: Style;
  pages: number;
}

/**
 * The largest style whose clues fit the pages allowed: one for a weekday,
 * two for a bigger grid (Sunday's). With nothing fitting, the smallest,
 * over as many pages as it takes.
 */
export function planCluePages(p: GridPuzzle): CluePlan {
  const allowed = p.width * p.height > 300 ? 2 : 1;
  for (const style of CLUE_PAGE_STYLES) {
    const {pages} = place(items(p, style));
    if (pages <= allowed) {
      return {style, pages};
    }
  }
  const style = CLUE_PAGE_STYLES[CLUE_PAGE_STYLES.length - 1];
  return {style, pages: place(items(p, style)).pages};
}

/** The clue pages' layouts, in order. */
export function cluePageLayouts(
  p: GridPuzzle,
  size: Size = MANTA_PAGE,
): PageLayout[] {
  const s = size.width / MANTA_PAGE.width;
  const u = (n: number) => Math.round(n * s);
  const R = (left: number, top: number, w: number, h: number): Rect => ({
    left: u(left),
    top: u(top),
    right: u(left + w),
    bottom: u(top + h),
  });
  const {style: st} = planCluePages(p);
  const {placed, pages} = place(items(p, st));
  const shapes: Shape[][] = Array.from({length: pages}, () => []);
  const text = (
    page: number,
    x: number,
    y: number,
    t: string,
    sz: number,
    weight: 400 | 700,
    opts: {anchor?: 'start' | 'middle' | 'end'; grey?: number} = {},
  ) =>
    shapes[page].push({
      kind: 'text',
      at: {x: u(x), y: u(y)},
      text: t,
      size: u(sz),
      weight,
      anchor: opts.anchor ?? 'start',
      grey: opts.grey ?? 0,
    });
  for (let k = 0; k < pages; k++) {
    text(k, 100, 120, p.title, 38, 700);
    text(
      k,
      1820,
      120,
      pages > 1 ? `Clues ${k + 1} of ${pages}` : 'Clues',
      28,
      400,
      {anchor: 'end', grey: TEXT_GREY},
    );
    text(
      k,
      960,
      2510,
      `Supernote Puzzles · ${p.title} · the grid is on the first page`,
      24,
      400,
      {anchor: 'middle', grey: LABEL_GREY},
    );
  }
  for (const {item, page, x, y} of placed) {
    if (item.heading) {
      text(page, x, y + 44, item.heading, 38, 700);
      continue;
    }
    shapes[page].push({
      kind: 'rect',
      rect: R(x, y + st.size - BOX + 4, BOX, BOX),
      strokeWidth: Math.max(1, u(2)),
      stroke: 0,
    });
    text(page, x + BOX + 10, y + st.size, String(item.number), st.size, 700);
    (item.lines ?? []).forEach((line, i) =>
      text(
        page,
        x + BOX + 10 + numberWidth(st),
        y + st.size + i * st.line,
        line,
        st.size,
        400,
      ),
    );
  }
  return shapes.map((sh, k) => ({
    id: `xwclues-${p.id}-p${k + 1}`,
    title: `${p.title} · clues`,
    size,
    shapes: sh,
    cells: [],
    groups: [],
    zones: [],
    areas: {},
  }));
}
