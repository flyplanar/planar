/**
 * Which provider to ask about a flight, and how often. Requests are the user's own quota: a flight is
 * asked about more and more often as it gets closer, and hardly at all when it is weeks away.
 */
import type { FlightStatusReport } from './aerodatabox.ts';
import { arrivalInstant, departureInstantOf, isFlightOver, type FlightTiming } from './flight-end.ts';
import type { StatusProviderId } from './status-provider.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Whole days from now to a local date ("YYYY-MM-DD"), negative once it is past. */
export function daysAhead(date: string, now: Date): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / DAY);
}

/**
 * Providers to ask, best first; the next one is only asked when the one before does not know the
 * flight. With both keys, FlightAware (live, richer) takes the flights within a day and AeroDataBox
 * those further away. Any other choice is the user's own provider alone.
 */
export function providersFor(chosen: StatusProviderId, withKey: readonly StatusProviderId[], days: number): StatusProviderId[] {
  const both = withKey.includes('flightaware') && withKey.includes('aerodatabox');
  if (both && (chosen === 'flightaware' || chosen === 'aerodatabox')) {
    return Math.abs(days) <= 1 ? ['flightaware', 'aerodatabox'] : ['aerodatabox', 'flightaware'];
  }
  return withKey.includes(chosen) ? [chosen] : [];
}

/** The shortest time between two automatic requests: opening the app twice in a row asks once. */
export const LAUNCH_INTERVAL_MS = 15 * MINUTE;

const FINAL = new Set(['landed', 'arrived', 'diverted']);
const MOVING = new Set(['boarding', 'departed', 'airborne']);

/** The flight looks over, but only by a report older than the landing it expected: it may have been delayed since. */
export function isReportOutdated(flight: FlightTiming, report: FlightStatusReport | null | undefined, now: Date): boolean {
  if (!report || FINAL.has(report.status) || report.status === 'cancelled' || Math.abs(daysAhead(flight.departure_date, now)) > 1) return false;
  const arrival = arrivalInstant(flight, report);
  return arrival !== null && report.fetchedAt < arrival;
}

/** How long the last answer is good for; Infinity when there is nothing more to learn by asking. */
export function refreshInterval(provider: StatusProviderId, flight: FlightTiming, report: FlightStatusReport | null, now: Date): number {
  // The logbook asks once more, for the final times.
  if (isFlightOver(flight, report, now)) return isReportOutdated(flight, report, now) ? LAUNCH_INTERVAL_MS : Infinity;
  if (report?.status === 'cancelled') return 12 * HOUR;
  // Landed: only the gate time and the belt are still to come.
  if (report && FINAL.has(report.status)) return LAUNCH_INTERVAL_MS;
  // The free AeroDataBox plan has about 200 answers a month: a single flight must not take half of them.
  const live = provider === 'flightaware' || provider === 'instance' ? 5 * MINUTE : 10 * MINUTE;
  if (report && MOVING.has(report.status)) return 2 * live;

  const departure = departureInstantOf(flight, report);
  const until = departure !== null ? departure - now.getTime() : daysAhead(flight.departure_date, now) * DAY;
  if (until <= 3 * HOUR) return live;
  if (until <= DAY) return LAUNCH_INTERVAL_MS;
  // AirLabs only knows the flight of a number that is closest to now.
  if (provider === 'airlabs' && until > 1.5 * DAY) return Infinity;
  // FlightAware bills each request and its timetable does not move that far ahead.
  if (until <= 3 * DAY) return provider === 'flightaware' ? 3 * HOUR : LAUNCH_INTERVAL_MS;
  if (until <= 7 * DAY) return DAY;
  if (until <= 30 * DAY) return 3 * DAY;
  return 6 * DAY;
}
