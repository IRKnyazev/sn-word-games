import {scanMarks, type MarksTarget} from '../../src/app/mini';
import type {Rect} from '../../src/layout/geometry';
import {
  fakeSdk,
  ok,
  strokeIn,
  strokeWithPoints,
  testContext,
} from '../helpers/fakes';

const ZONE: Rect = {left: 100, top: 100, right: 300, bottom: 300};

/** A stroke of `n` points that starts at `x, y` and wanders right. */
const longStroke = (x: number, y: number, n: number) =>
  strokeWithPoints(
    Array.from({length: n}, (_, i) => ({x: x + i / 10, y: y + (i % 5)})),
  );

describe('reading ink in a zone', () => {
  const short = strokeIn({left: 150, top: 150, right: 180, bottom: 180});
  const long = longStroke(120, 120, 900);
  const outside = longStroke(400, 400, 900);
  const els = [short, long, outside];
  const target = (extra: Partial<MarksTarget> = {}): MarksTarget => ({
    path: '/n.note',
    page: 0,
    buttons: [],
    isOurs: () => false,
    ink: ZONE,
    ...extra,
  });
  const scan = async (t: MarksTarget) => {
    const ctx = testContext(fakeSdk({getElements: async () => ok(els)}));
    const found = await scanMarks(ctx, t, {dots: false, ink: true});
    return found?.ink.map(s => s.num) ?? [];
  };

  it('reads only tick-sized strokes by default (a Midi clue panel)', async () => {
    expect(await scan(target())).toEqual([short.numInPage]);
  });

  it('reads handwriting of any length where asked, if it starts there', async () => {
    expect(await scan(target({inkAnyLength: true}))).toEqual([
      short.numInPage,
      long.numInPage,
    ]);
  });
});
