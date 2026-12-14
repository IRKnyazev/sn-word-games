import {
  canPick,
  compareMonths,
  FIRST_MONTH,
  monthOf,
  monthTitle,
  monthWeeks,
  shiftMonth,
} from '../../src/ui/calendar';

describe('the menu calendar (owner, 2026-12-13)', () => {
  it('lays a month out in weeks starting on Sunday', () => {
    // 1 December 2026 is a Tuesday; the month has 31 days.
    const weeks = monthWeeks({year: 2026, month: 12});
    expect(weeks).toHaveLength(5);
    expect(weeks[0]).toEqual([
      null,
      null,
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
    ]);
    expect(weeks[4]).toEqual([
      '2026-12-27',
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      null,
      null,
    ]);
    expect(weeks.every(w => w.length === 7)).toBe(true);
  });

  it('knows February in a leap year, and a month that fills six weeks', () => {
    const feb = monthWeeks({year: 2028, month: 2}).flat().filter(Boolean);
    expect(feb).toHaveLength(29);
    // 1 August 2026 is a Saturday: 31 days need six rows.
    expect(monthWeeks({year: 2026, month: 8})).toHaveLength(6);
  });

  it('steps months across years and compares them', () => {
    expect(shiftMonth({year: 2026, month: 12}, 1)).toEqual({
      year: 2027,
      month: 1,
    });
    expect(shiftMonth({year: 2026, month: 1}, -1)).toEqual({
      year: 2025,
      month: 12,
    });
    expect(shiftMonth({year: 2026, month: 3}, -12)).toEqual({
      year: 2025,
      month: 3,
    });
    expect(compareMonths(monthOf('2026-12-11'), {year: 2026, month: 12})).toBe(
      0,
    );
    expect(compareMonths(FIRST_MONTH, {year: 2026, month: 1})).toBeLessThan(0);
    expect(monthTitle({year: 2026, month: 12})).toBe('December 2026');
  });

  it("doesn't offer days after today", () => {
    expect(canPick('2026-12-13', '2026-12-13')).toBe(true);
    expect(canPick('2026-12-11', '2026-12-13')).toBe(true);
    expect(canPick('2026-12-14', '2026-12-13')).toBe(false);
  });
});
