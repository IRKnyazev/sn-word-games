import {agreesWithClock, deviceZone, offsetZone} from '../../src/mc/zone';

/** An Intl stand-in that names a zone and formats `now` as given. */
function fakeIntl(
  zone: unknown,
  parts?: Record<string, number>,
  opts: {throwOnFormat?: boolean} = {},
) {
  return {
    DateTimeFormat: () => ({
      resolvedOptions: () => ({timeZone: zone}),
      formatToParts: () => {
        if (opts.throwOnFormat) {
          throw new RangeError('bad zone');
        }
        return Object.entries(parts ?? {}).map(([type, v]) => ({
          type,
          value: String(v),
        }));
      },
    }),
  };
}

const NOW = new Date(2026, 11, 7, 19, 5);
const SAME = {year: 2026, month: 12, day: 7, hour: 19, minute: 5};

describe('the device time zone', () => {
  it('takes the name the device gives', () => {
    expect(deviceZone(NOW, fakeIntl('Area/Some_City')).name).toBe(
      'Area/Some_City',
    );
    expect(deviceZone(NOW, fakeIntl('UTC')).name).toBe('UTC');
  });

  it('has no name without Intl, or with an odd one', () => {
    expect(deviceZone(NOW, undefined as unknown).name).toBe(
      deviceZone(NOW).name,
    );
    expect(deviceZone(NOW, null).name).toBeNull();
    expect(deviceZone(NOW, {}).name).toBeNull();
    expect(deviceZone(NOW, fakeIntl(undefined)).name).toBeNull();
    expect(deviceZone(NOW, fakeIntl('not a zone?')).name).toBeNull();
    expect(
      deviceZone(NOW, {
        DateTimeFormat: () => {
          throw new Error('no');
        },
      }).name,
    ).toBeNull();
  });

  it('turns the clock offset into an Etc/GMT zone (signs reversed)', () => {
    expect(offsetZone(300)).toBe('Etc/GMT+5');
    expect(offsetZone(-60)).toBe('Etc/GMT-1');
    expect(offsetZone(0)).toBe('Etc/UTC');
    expect(offsetZone(-840)).toBe('Etc/GMT-14');
    expect(offsetZone(330)).toBeNull();
    expect(offsetZone(-345)).toBeNull();
    expect(offsetZone(NaN)).toBeNull();
  });

  it('checks a zone against the clock', () => {
    expect(agreesWithClock('Area/City', NOW, fakeIntl('x', SAME))).toBe(true);
    expect(
      agreesWithClock('Area/City', NOW, fakeIntl('x', {...SAME, hour: 18})),
    ).toBe(false);
    // Some engines write midnight as hour 24.
    const midnight = new Date(2026, 11, 7, 0, 5);
    expect(
      agreesWithClock(
        'Area/City',
        midnight,
        fakeIntl('x', {...SAME, hour: 24}),
      ),
    ).toBe(true);
    expect(
      agreesWithClock(
        'Area/City',
        NOW,
        fakeIntl('x', SAME, {throwOnFormat: true}),
      ),
    ).toBeNull();
    expect(agreesWithClock('Area/City', NOW, null)).toBeNull();
  });
});
