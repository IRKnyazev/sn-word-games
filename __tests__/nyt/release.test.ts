import {
  clockTime,
  crosswordReleaseUtc,
  newYorkSummerTime,
} from '../../src/nyt/release';

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 16);

describe('when the NYT puts out a crossword', () => {
  it('is 10 p.m. New York time the evening before, Monday to Saturday', () => {
    // Tuesday 8 December: Monday 22:00 EST is 03:00 UTC.
    expect(iso(crosswordReleaseUtc('2026-12-08'))).toBe('2026-12-08T03:00');
    // Saturday 12 December: Friday 22:00 EST.
    expect(iso(crosswordReleaseUtc('2026-12-12'))).toBe('2026-12-12T03:00');
    // Monday 14 December: Sunday 22:00 EST.
    expect(iso(crosswordReleaseUtc('2026-12-14'))).toBe('2026-12-14T03:00');
    // Across a month and a year.
    expect(iso(crosswordReleaseUtc('2027-01-01'))).toBe('2027-01-01T03:00');
  });

  it("is 6 p.m. on Saturday for Sunday's", () => {
    // Sunday 13 December: Saturday 18:00 EST is 23:00 UTC.
    expect(iso(crosswordReleaseUtc('2026-12-13'))).toBe('2026-12-12T23:00');
  });

  it('follows New York summer time', () => {
    // Tuesday 7 July: Monday 22:00 EDT is 02:00 UTC.
    expect(iso(crosswordReleaseUtc('2026-07-07'))).toBe('2026-07-07T02:00');
    // Summer time starts Sunday 8 March 2026: that evening is summer time.
    expect(newYorkSummerTime(2026, 3, 7)).toBe(false);
    expect(newYorkSummerTime(2026, 3, 8)).toBe(true);
    expect(iso(crosswordReleaseUtc('2026-03-09'))).toBe('2026-03-09T02:00');
    // It ends Sunday 1 November 2026: that evening is winter time.
    expect(newYorkSummerTime(2026, 10, 31)).toBe(true);
    expect(newYorkSummerTime(2026, 11, 1)).toBe(false);
    expect(iso(crosswordReleaseUtc('2026-11-01'))).toBe('2026-10-31T22:00');
    expect(iso(crosswordReleaseUtc('2026-11-02'))).toBe('2026-11-02T03:00');
  });

  it('shows a time as the clock does', () => {
    const at = crosswordReleaseUtc('2026-12-08');
    const t = new Date(at);
    expect(clockTime(at)).toBe(
      `${String(t.getHours()).padStart(2, '0')}:${String(
        t.getMinutes(),
      ).padStart(2, '0')}`,
    );
    expect(clockTime(at)).toMatch(/^\d{2}:\d{2}$/);
  });
});
