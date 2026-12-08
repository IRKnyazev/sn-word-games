/**
 * The time zone Minute Cryptic needs to pick "today" (its `tz` parameter;
 * DECISIONS 2026-12-05). The browser sends the zone's name; the plugin asks
 * the device for the same.
 *
 * A zone's name says roughly where the owner is, so it is never logged
 * (owner's rule): only whether there is one, and whether it agrees with the
 * clock.
 */

/** The parts of Intl the plugin uses (Hermes may lack some of them). */
export interface IntlLike {
  DateTimeFormat: (
    locales?: string,
    options?: Record<string, unknown>,
  ) => {
    resolvedOptions(): {timeZone?: string};
    formatToParts(d: Date): {type: string; value: string}[];
  };
}

export interface DeviceZone {
  /** The IANA name the device gives ("Area/City"), or null. Never logged. */
  name: string | null;
  /**
   * The clock's offset as an "Etc/GMT±N" zone, or null when the offset
   * isn't whole hours. Never logged either.
   */
  offsetZone: string | null;
}

const ZONE_NAME = /^(?:[A-Za-z][A-Za-z0-9_+-]*)(?:\/[A-Za-z0-9_+-]+){0,2}$/;

function intlOf(intl: unknown): IntlLike | null {
  const i = intl as Partial<IntlLike> | undefined;
  return i && typeof i.DateTimeFormat === 'function' ? (i as IntlLike) : null;
}

export function deviceZone(
  now: Date,
  intl: unknown = (globalThis as {Intl?: unknown}).Intl,
): DeviceZone {
  let name: string | null = null;
  const i = intlOf(intl);
  if (i) {
    try {
      const z = i.DateTimeFormat().resolvedOptions().timeZone;
      name = typeof z === 'string' && ZONE_NAME.test(z) ? z : null;
    } catch {
      name = null;
    }
  }
  return {name, offsetZone: offsetZone(now.getTimezoneOffset())};
}

/**
 * "Etc/GMT+5" for a clock 5 hours behind UTC (getTimezoneOffset 300): the
 * Etc zones' signs are the other way round from the usual "UTC−5".
 */
export function offsetZone(minutesBehindUtc: number): string | null {
  if (!Number.isFinite(minutesBehindUtc) || minutesBehindUtc % 60 !== 0) {
    return null;
  }
  const h = minutesBehindUtc / 60;
  if (h === 0) {
    return 'Etc/UTC';
  }
  if (h < -14 || h > 12) {
    return null;
  }
  return `Etc/GMT${h > 0 ? '+' : '-'}${Math.abs(h)}`;
}

/**
 * Whether a zone shows the same date and time as the device's clock: true,
 * false, or null when the device can't tell (no Intl, or it refused the
 * zone).
 */
export function agreesWithClock(
  zone: string,
  now: Date,
  intl: unknown = (globalThis as {Intl?: unknown}).Intl,
): boolean | null {
  const i = intlOf(intl);
  if (!i) {
    return null;
  }
  try {
    const parts = i
      .DateTimeFormat('en-US', {
        timeZone: zone,
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        hourCycle: 'h23',
      })
      .formatToParts(now);
    const get = (t: string) =>
      Number(parts.find(p => p.type === t)?.value ?? NaN);
    return (
      get('year') === now.getFullYear() &&
      get('month') === now.getMonth() + 1 &&
      get('day') === now.getDate() &&
      get('hour') % 24 === now.getHours() &&
      get('minute') === now.getMinutes()
    );
  } catch {
    return null;
  }
}

/**
 * The zone to send (M-C.0): the clock's offset as "Etc/GMT±N", which gives
 * the same day and says less about where the owner is; the zone's name
 * only when the offset isn't whole hours. Null when there is neither.
 */
export function zoneToSend(
  now: Date,
  intl: unknown = (globalThis as {Intl?: unknown}).Intl,
): string | null {
  const z = deviceZone(now, intl);
  return z.offsetZone ?? z.name;
}
