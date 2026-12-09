import {
  clearReadingCache,
  keepReading,
  keptReading,
  readingKey,
} from '../../src/recognise/cache';
import type {ElementInfo} from '../../src/probes/elements';

const stroke = (left: number, nPoints = 12): ElementInfo => ({
  index: 0,
  type: 0,
  nPoints,
  bounds: {left, top: 10, right: left + 30, bottom: 50},
});

describe('kept readings', () => {
  it('are found again only for the same strokes, read the same way, on the same page', () => {
    const a = [stroke(100), stroke(140)];
    keepReading(readingKey('n#0', 'across', a), 'CAT');
    expect(keptReading(readingKey('n#0', 'across', a))).toBe('CAT');
    expect(
      keptReading(readingKey('n#0', 'across', [stroke(100), stroke(141)])),
    ).toBeUndefined();
    expect(
      keptReading(readingKey('n#0', 'across', [stroke(100), stroke(140, 13)])),
    ).toBeUndefined();
    expect(keptReading(readingKey('n#0', 'row', a))).toBeUndefined();
    expect(keptReading(readingKey('n#1', 'across', a))).toBeUndefined();
    clearReadingCache();
    expect(keptReading(readingKey('n#0', 'across', a))).toBeUndefined();
  });
});
