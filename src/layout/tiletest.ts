/**
 * P10 (M3.0) "Tile test" page: four squares to write a letter in, then
 * shaded with grey tiles to see whether a tile hides ink written before it.
 * Wordle's feedback needs that (owner's choice, 2026-11-29: fill squares
 * dark grey for right spot, light grey for wrong spot, the P6 greys).
 */
import type {Rect, Size} from './geometry';
import {MANTA_PAGE} from './probe';
import type {PageLayout, Shape} from './types';

export type TileKind =
  | 'solid-light'
  | 'solid-dark'
  | 'clear-light'
  | 'clear-dark';

export const TILE_KINDS: readonly TileKind[] = [
  'solid-light',
  'solid-dark',
  'clear-light',
  'clear-dark',
];

/** P6's greys (M0): the owner asked for exactly these. */
export const TILE_GREY = {light: 0xc9, dark: 0x9d} as const;

const LABELS: Record<TileKind, string> = {
  'solid-light': 'Solid light grey',
  'solid-dark': 'Solid dark grey',
  'clear-light': 'See-through light grey',
  'clear-dark': 'See-through dark grey',
};

export const TILE_SQUARE = 400;
export const TILE_BORDER = 6;

export interface TileTestLayout {
  page: PageLayout;
  /** Inside each square's border: where a tile goes. */
  inner: Record<TileKind, Rect>;
}

export function tileTestLayout(size: Size = MANTA_PAGE): TileTestLayout {
  const shapes: Shape[] = [];
  const text = (
    x: number,
    y: number,
    t: string,
    sz: number,
    weight: 400 | 700 = 400,
  ) =>
    shapes.push({
      kind: 'text',
      at: {x, y},
      text: t,
      size: sz,
      weight,
      anchor: 'start',
      grey: 0,
    });
  text(120, 150, 'Tile test (P10)', 52, 700);
  text(120, 220, 'Write one big letter in each square, then', 32);
  text(120, 266, 'Puzzles → P10 → Shade the squares.', 32);
  const inner = {} as Record<TileKind, Rect>;
  TILE_KINDS.forEach((kind, i) => {
    const left = 260 + (i % 2) * 800;
    const top = 400 + Math.floor(i / 2) * 700;
    const rect = {
      left,
      top,
      right: left + TILE_SQUARE,
      bottom: top + TILE_SQUARE,
    };
    shapes.push({kind: 'rect', rect, strokeWidth: TILE_BORDER, stroke: 0});
    inner[kind] = {
      left: left + TILE_BORDER,
      top: top + TILE_BORDER,
      right: left + TILE_SQUARE - TILE_BORDER,
      bottom: top + TILE_SQUARE - TILE_BORDER,
    };
    text(left, top + TILE_SQUARE + 56, LABELS[kind], 32, 700);
  });
  return {
    page: {
      id: 'tile-test',
      title: 'Tile test',
      size,
      shapes,
      cells: [],
      groups: [],
      zones: [],
      areas: {},
    },
    inner,
  };
}
