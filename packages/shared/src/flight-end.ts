import type { FlightStatusReport } from './aerodatabox.ts';
import { localDateString } from './flight-time.ts';

/** A flight stays in the Flights tab ("in progress") this long after it lands, then moves to the logbook. */
export const FLIGHT_OVER_AFTER_MS = 60 * 60_000;
/** Two flights are a connection when the second leaves the first one's arrival airport within this time. */
export const CONNECTION_MAX_MS = 24 * 60 * 60_000;
/** Connections shorter than this are flagged as tight. */
export const SHORT_CONNECTION_MIN = 45;

/** What decides where a flight belongs: its date, airports and, when known, its times. */
export interface FlightTiming {
  /** Local departure date "YYYY-MM-DD". */
  departure_date: string;
  /** Departure instant (ms) when the user or a provider gave one. */
  departure_at: number | null;
  /** Block time in minutes, when known. */
  duration_min: number | null;
}

export interface FlightLeg extends FlightTiming {
  dep_ident: string;
  arr_ident: string;
}

export type FlightStage = 'upcoming' | 'current' | 'over';

const parse = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
};

/** Best known departure instant (ms): the provider's times first, else the one stored with the flight. */
export function departureInstantOf(flight: FlightTiming, report: FlightStatusReport | null | undefined): number | null {
  if (report) {
    const gate = report.departure.gateTime;
    const at = parse(gate.actual) ?? parse(gate.estimated) ?? parse(gate.scheduled);
    if (at !== null) return at;
  }
  return flight.departure_at;
}

/** A smaller delay at the departure is often made up on the way. */
const DELAY_KEPT_MS = 30 * 60_000;

/** Best known arrival instant (ms): the provider's times first, else departure + block time. */
export function arrivalInstant(flight: FlightTiming, report: FlightStatusReport | null | undefined): number | null {
  if (report) {
    const gate = report.arrival.gateTime;
    const runway = report.arrival.runwayTime;
    const scheduled = parse(gate.scheduled);
    const announced = parse(gate.estimated) ?? parse(runway.estimated);
    const actual = parse(gate.actual) ?? parse(runway.actual);
    if (actual !== null) return actual;
    // An arrival still announced on time after a late departure was never brought up to date.
    if (scheduled !== null && (announced === null || announced === scheduled)) {
      const left = report.departure.gateTime;
      const planned = parse(left.scheduled);
      const delay = planned === null ? 0 : (parse(left.actual) ?? parse(report.departure.runwayTime.actual) ?? parse(left.estimated) ?? planned) - planned;
      return delay > DELAY_KEPT_MS ? scheduled + delay : scheduled;
    }
    if (announced !== null) return announced;
  }
  if (flight.departure_at !== null && flight.duration_min !== null) return flight.departure_at + flight.duration_min * 60_000;
  return null;
}

/**
 * Whether a flight belongs to the past (logbook) rather than to the Flights tab: it landed more
 * than an hour ago. A landed flight without any arrival time counts from when its status was
 * fetched. Without any time at all, a flight is over once its departure day has ended.
 */
export function isFlightOver(flight: FlightTiming, report: FlightStatusReport | null | undefined, now: Date): boolean {
  const landed = report?.status === 'landed' || report?.status === 'arrived';
  const arrival = arrivalInstant(flight, report) ?? (landed ? report!.fetchedAt : null);
  if (arrival !== null) return now.getTime() > arrival + FLIGHT_OVER_AFTER_MS;
  return flight.departure_date < localDateString(now);
}

/** Upcoming until it leaves, current while flying and for an hour after landing, then over. */
export function flightPhase(flight: FlightTiming, report: FlightStatusReport | null | undefined, now: Date): FlightStage {
  if (isFlightOver(flight, report, now)) return 'over';
  switch (report?.status) {
    case 'departed':
    case 'airborne':
    case 'diverted':
    case 'landed':
    case 'arrived':
      return 'current';
    case 'cancelled':
      return 'upcoming';
    default:
      break;
  }
  const departure = departureInstantOf(flight, report);
  return departure !== null && departure <= now.getTime() ? 'current' : 'upcoming';
}

const plannedDeparture = (flight: FlightTiming, report: FlightStatusReport | null | undefined): number | null =>
  parse(report?.departure.gateTime.scheduled) ?? flight.departure_at;

const plannedArrival = (flight: FlightTiming, report: FlightStatusReport | null | undefined): number | null =>
  parse(report?.arrival.gateTime.scheduled) ?? arrivalInstant(flight, null);

export interface Connection {
  /** Airport ident where the traveller changes planes. */
  airport: string;
  /** Time on the ground in minutes, when both times are known. Zero or less: the first flight now lands too late. */
  minutes: number | null;
}

/**
 * The connection from `first` to `next`, or null: the next flight leaves from the airport where the
 * first one lands (and does not fly back to the first one's origin), within 24 h of its arrival. Without times, flights on the same or the next day
 * still connect, without a duration. A connection that was planned stays one when a delay eats it up.
 */
export function connectionBetween(
  first: FlightLeg,
  firstReport: FlightStatusReport | null | undefined,
  next: FlightLeg,
  nextReport: FlightStatusReport | null | undefined,
): Connection | null {
  // Flying back to where the first flight left from is a return trip, not a connection.
  if (first.arr_ident !== next.dep_ident || next.arr_ident === first.dep_ident) return null;
  const arrival = arrivalInstant(first, firstReport);
  const departure = departureInstantOf(next, nextReport);
  if (arrival !== null && departure !== null) {
    const gap = departure - arrival;
    const planned = (plannedDeparture(next, nextReport) ?? departure) - (plannedArrival(first, firstReport) ?? arrival);
    const connects = gap > 0 ? gap <= CONNECTION_MAX_MS : planned > 0 && planned <= CONNECTION_MAX_MS;
    return connects ? { airport: first.arr_ident, minutes: Math.round(gap / 60_000) } : null;
  }
  const dayGap = (Date.parse(`${next.departure_date}T00:00:00Z`) - Date.parse(`${first.departure_date}T00:00:00Z`)) / 86_400_000;
  return dayGap === 0 || dayGap === 1 ? { airport: first.arr_ident, minutes: null } : null;
}
