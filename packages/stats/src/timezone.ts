import tzLookup from '@photostructure/tz-lookup';
import type { LatLon } from '@planar/shared';

export interface LocalDateTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  timeZone: string;
}

/** Estimate an IANA zone from airport coordinates using the offline CC0 timezone-boundary dataset. */
export function timeZoneAt(point: LatLon): string {
  return tzLookup(point.lat, point.lon);
}

/** Resolve a UTC instant into an airport's local wall-clock time, with UTC as a safe fallback. */
export function localDateTimeAt(instant: number, point: LatLon): LocalDateTime {
  let timeZone = 'UTC';
  try {
    timeZone = timeZoneAt(point);
  } catch {
    // Invalid coordinates do not prevent an imported flight from appearing in the logbook.
  }
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(instant));
    const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
    return { year: value('year'), month: value('month'), day: value('day'), hour: value('hour'), minute: value('minute'), timeZone };
  } catch {
    const date = new Date(instant);
    return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate(), hour: date.getUTCHours(), minute: date.getUTCMinutes(), timeZone: 'UTC' };
  }
}

/** Convert an airport-local date and time to UTC, including the zone's seasonal offset. */
export function localWallTimeToUtc(date: string, time: string, point: LatLon): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}(?::\d{2})?$/.test(time)) return null;
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute, second = 0] = time.split(':').map(Number);
  if (hour! > 23 || minute! > 59 || second! > 59) return null;
  const target = Date.UTC(year!, month! - 1, day!, hour!, minute!, second!);
  let candidate = target;
  for (let attempt = 0; attempt < 3; attempt++) {
    const local = localDateTimeAt(candidate, point);
    const observed = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, second!);
    const correction = target - observed;
    candidate += correction;
    if (correction === 0) return candidate;
  }
  return candidate;
}
