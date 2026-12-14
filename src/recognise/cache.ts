/**
 * What the recognizer read for a set of strokes, kept in memory for this
 * session so a CHECK doesn't read unchanged ink again (build 1105: a second
 * CHECK of an unchanged Midi made the same 20 calls, about 12 s). Never
 * logged or saved: it holds the owner's handwriting as text.
 *
 * A key names the note and page, how the strokes were read (an entry, a
 * Down entry as a row, one square) and each stroke by its bounds and
 * number of points, in order. A stroke added, removed or rewritten changes
 * the key.
 */
import type {ElementInfo} from '../probes/elements';

const readings = new Map<string, string>();
const MAX_KEPT = 1000;

/** A stroke as the key sees it: its bounds to the pixel and its points. */
export function strokeSig(i: ElementInfo): string {
  const b = i.bounds;
  return b
    ? `${Math.round(b.left)},${Math.round(b.top)},${Math.round(
        b.right,
      )},${Math.round(b.bottom)}/${i.nPoints}`
    : `?/${i.nPoints}`;
}

export function readingKey(
  where: string,
  how: string,
  strokes: readonly ElementInfo[],
): string {
  return `${where}|${how}|${strokes.map(strokeSig).join(';')}`;
}

export function keptReading(key: string): string | undefined {
  return readings.get(key);
}

/** Keeps a whole reading (never a partial one: part of it failed). */
export function keepReading(key: string, text: string): void {
  if (readings.size >= MAX_KEPT) {
    readings.clear();
  }
  readings.set(key, text);
}

/** For tests, and when nothing kept should be trusted. */
export function clearReadingCache(): void {
  readings.clear();
}
