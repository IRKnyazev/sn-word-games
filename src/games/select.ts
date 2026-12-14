/**
 * Choosing an entry on a crossword page (owner, build 1112: "if i click on
 * a number on the grid a pop up should appear with the clue … have the
 * cross word grid get shaded for a selected clue"). A tap on a square's
 * number shows that number's clues and outlines their squares; a tap on a
 * clue outlines its squares, and a second tap takes the outline off. Pure.
 */
import {contains, type Point} from '../layout/geometry';
import type {MiniLayout} from '../layout/mini';
import {cellKey, type GridPuzzle} from '../model/grid';

export type CrosswordHit =
  /** A square's number: the entries that start there, Across first. */
  | {kind: 'number'; number: number; entries: string[]}
  /**
   * A clue's text. On a Midi with one list at a time both lists' clues are
   * printed in the same place, so there can be one per list.
   */
  | {kind: 'clue'; entries: string[]};

/** What a tap at `at` touched: a square's number, a clue, or nothing. */
export function hitAt(
  p: GridPuzzle,
  layout: MiniLayout,
  at: Point,
): CrosswordHit | null {
  for (const [key, r] of Object.entries(layout.numberRects)) {
    if (contains(r, at)) {
      const starting = p.entries
        .filter(e => e.cells.length > 0 && cellKey(e.cells[0]) === key)
        .sort((a, b) =>
          a.direction === b.direction ? 0 : a.direction === 'across' ? -1 : 1,
        );
      if (starting.length > 0) {
        return {
          kind: 'number',
          number: starting[0].number,
          entries: starting.map(e => e.id),
        };
      }
    }
  }
  const clues = p.entries
    .filter(e => layout.clueRects[e.id] && contains(layout.clueRects[e.id], at))
    .map(e => e.id);
  return clues.length > 0 ? {kind: 'clue', entries: clues} : null;
}

/**
 * The entries to outline after a tap: a number's entries; a clue alone, or
 * none when it was the one outlined. `shown` is the list on show (a Midi
 * with one list at a time); a clue of the other list isn't on the page.
 */
export function nextOutline(
  p: GridPuzzle,
  hit: CrosswordHit,
  outlined: readonly string[],
  shown?: 'across' | 'down',
): string[] {
  if (hit.kind === 'number') {
    return [...hit.entries];
  }
  const id = hit.entries.find(x => {
    const e = p.entries.find(en => en.id === x);
    return e !== undefined && (shown === undefined || e.direction === shown);
  });
  if (id === undefined) {
    return [...outlined];
  }
  return outlined.length === 1 && outlined[0] === id ? [] : [id];
}

export const sameEntries = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every(x => b.includes(x));

/**
 * The popup after a tap on a number: each clue that starts there with its
 * length. Shown to the owner, never logged.
 */
export function cluePopup(p: GridPuzzle, ids: readonly string[]): string {
  return ids
    .flatMap(id => {
      const e = p.entries.find(x => x.id === id);
      return e
        ? [
            `${e.number} ${e.direction === 'across' ? 'Across' : 'Down'} (${
              e.cells.length
            })\n${e.clue}`,
          ]
        : [];
    })
    .join('\n\n');
}

/** For the log: which tap it was, by number or entry id only. */
export function describeHit(hit: CrosswordHit): string {
  return hit.kind === 'number'
    ? `number ${hit.number} (${hit.entries.join(', ')})`
    : `clue ${hit.entries.join(' or ')}`;
}
