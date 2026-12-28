/**
 * Which provider to ask about a flight, and how often. Requests are the user's own quota: a flight is
 * asked about more and more often as it gets closer, and hardly at all when it is weeks away.
 */
import type { FlightStatusReport } from './aerodatabox.ts';
import { arrivalInstant, departureInstantOf, isFlightOver, type FlightTiming } from './flight-end.ts';
import { tellsTaxi } from './flight-moment.ts';
import type { StatusProviderId } from './status-provider.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Whole days from now to a local date ("YYYY-MM-DD"), negative once it is past. */
export function daysAhead(date: string, now: Date): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / DAY);
}

/**
 * The provider to ask: the one the user chose, alone. Another one never stands in for it, even with a
 * key: FlightAware forbids its data to be a backfill, or to have one.
 */
export function providersFor(chosen: StatusProviderId, withKey: readonly StatusProviderId[]): StatusProviderId[] {
  return withKey.includes(chosen) ? [chosen] : [];
}

/** The shortest time between two automatic requests: opening the app twice in a row asks once. */
export const LAUNCH_INTERVAL_MS = 15 * MINUTE;

const FINAL = new Set(['landed', 'arrived', 'diverted']);
const MOVING = new Set(['departed', 'airborne']);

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
  // Taxiing, the take-off follows within minutes; other providers say "departed" for the whole flight.
  if (report && MOVING.has(report.status)) return report.status === 'departed' && tellsTaxi(report) ? live : 2 * live;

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
