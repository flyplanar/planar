import tzLookup from '@photostructure/tz-lookup';
import { distanceM, interpolateGreatCircle, type LatLon } from '@planar/shared';

/** Sampling step along a route; finer than most time-zone strips crossed at cruise. */
const ROUTE_STEP_M = 25_000;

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

/** IANA zones crossed by a route, sampled every 25 km on great circles, in order of first contact. */
export function timeZonesAlongPath(path: readonly LatLon[]): string[] {
  const found = new Set<string>();
  const add = (point: LatLon) => {
    try {
      found.add(timeZoneAt(point));
    } catch {
      // Invalid samples are skipped; the remaining route still yields its zones.
    }
  };
  if (!path.length) return [];
  add(path[0]!);
  for (let segment = 1; segment < path.length; segment++) {
    const from = path[segment - 1]!;
    const to = path[segment]!;
    const steps = Math.max(1, Math.ceil(distanceM(from, to) / ROUTE_STEP_M));
    for (let index = 1; index <= steps; index++) add(interpolateGreatCircle(from, to, index / steps));
  }
  return [...found];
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
