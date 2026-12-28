/**
 * Where a flight stands right now, from what its provider said and the clock. A provider that has not
 * confirmed a departure is never replaced by a guess: the clock alone gives `awaiting` or `assumed`.
 */
import type { FlightStatusReport } from './aerodatabox.ts';
import { arrivalInstant, departureInstantOf, isFlightOver, type FlightTiming } from './flight-end.ts';
import { estimateBlockMinutes, localDateString } from './flight-time.ts';
import { distanceM, initialBearingDeg, type LatLon } from './geo.ts';

export type FlightMomentKind =
  /** At the gate, the departure is ahead. */
  | 'before'
  | 'boarding'
  /** The departure time has passed and nobody has confirmed it. */
  | 'awaiting'
  /** Off the gate, not in the air yet. Only some providers tell. */
  | 'taxi'
  /** Left, without knowing whether it is in the air yet. */
  | 'departed'
  | 'airborne'
  /** By the timetable alone, it should be in the air. */
  | 'assumed'
  /** On the runway of its destination, not at the gate yet. */
  | 'landed'
  | 'arrived'
  /** By the timetable alone, it should have landed. */
  | 'assumedLanded'
  | 'cancelled'
  | 'diverted';

export interface FlightMoment {
  kind: FlightMomentKind;
  /** Instant (ms) of what comes next: leaving the gate, taking off or landing; of what just happened once landed. */
  at: number | null;
  /** What `at` is. */
  next: 'gate' | 'takeoff' | 'landing' | 'arrival' | null;
}

const ms = (iso: string | null | undefined): number | null => {
  const at = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(at) ? at : null;
};

/** An unconfirmed departure stays "about to leave" this long; the report is then too old to say so. */
const AWAITING_MS = 20 * 60_000;
/** An arrival nobody confirmed is waited for this long, or longer when its provider has had news since. */
const OVERDUE_MS = 20 * 60_000;
const OVERDUE_WITH_NEWS_MS = 2 * 60 * 60_000;
/** Longest taxi to a gate; past it, a gate time that never came is not waited for. */
const TAXI_IN_MS = 45 * 60_000;

/** FlightAware says "departed" for the gate and "airborne" for the runway; the others use one word for both. */
export const tellsTaxi = (report: FlightStatusReport): boolean => report.provider === 'flightaware' || report.source === 'flightaware';

export function flightMoment(flight: FlightTiming, report: FlightStatusReport | null | undefined, now: number): FlightMoment {
  const departure = departureInstantOf(flight, report);
  const arrival = arrivalInstant(flight, report);
  const runway = report?.arrival.runwayTime;
  const landing: Pick<FlightMoment, 'at' | 'next'> =
    ms(runway?.estimated) !== null ? { at: ms(runway!.estimated), next: 'landing' } : { at: arrival, next: arrival === null ? null : 'arrival' };

  switch (report?.status) {
    case 'cancelled':
      return { kind: 'cancelled', at: null, next: null };
    case 'diverted':
      return { kind: 'diverted', at: null, next: null };
    case 'arrived':
      return { kind: 'arrived', at: ms(report.arrival.gateTime.actual) ?? ms(runway?.actual), next: null };
    case 'landed': {
      const touchdown = ms(runway?.actual) ?? report.fetchedAt;
      const parked = ms(report.arrival.gateTime.actual) !== null || now - touchdown > TAXI_IN_MS;
      return { kind: parked ? 'arrived' : 'landed', at: ms(report.arrival.gateTime.actual) ?? ms(runway?.actual), next: null };
    }
    case 'airborne':
    case 'departed': {
      // Never closed by its provider: it does not stay in the air. What counts is when the provider last had
      // news of the flight, not when it was asked: it repeats the same old answer for hours.
      const news = ms(report.updatedAt);
      const wait = arrival !== null && news !== null && news >= arrival ? OVERDUE_WITH_NEWS_MS : OVERDUE_MS;
      if (arrival !== null ? now > arrival + wait : isFlightOver(flight, report, new Date(now))) return { kind: 'assumedLanded', at: null, next: null };
      const inTheAir = report.status === 'airborne' || ms(report.departure.runwayTime.actual) !== null;
      if (inTheAir) return { kind: 'airborne', ...landing };
      if (!tellsTaxi(report)) return { kind: 'departed', ...landing };
      const takeoff = ms(report.departure.runwayTime.estimated);
      return { kind: 'taxi', at: takeoff, next: takeoff === null ? null : 'takeoff' };
    }
    default:
      break;
  }

  // Without any time, a flight is over once its day has ended.
  if (departure === null && flight.departure_date < localDateString(new Date(now))) return { kind: 'assumedLanded', at: null, next: null };
  const ahead: FlightMoment = { kind: report?.status === 'boarding' ? 'boarding' : 'before', at: departure, next: departure === null ? null : 'gate' };
  if (departure === null || departure > now) return ahead;
  // The clock has passed the departure: the provider answers late, or the flight does leave late.
  const saidSince = !!report && report.fetchedAt >= departure && now - report.fetchedAt < AWAITING_MS;
  if (saidSince || (report && now - departure < AWAITING_MS)) return { kind: 'awaiting', at: departure, next: 'gate' };
  if (arrival !== null && arrival <= now) return { kind: 'assumedLanded', at: null, next: null };
  return { kind: 'assumed', ...landing };
}

/** The aircraft has left the gate and is not back at one, as far as its provider said. */
export const isMoving = (kind: FlightMomentKind): boolean => kind === 'taxi' || kind === 'departed' || kind === 'airborne';

export interface BlockTime {
  minutes: number;
  /** Guessed from the distance: neither the provider nor the user gave the times. */
  estimated: boolean;
}

interface RecordedTimes extends FlightTiming {
  dep_scheduled_at?: number | null;
  dep_actual_at?: number | null;
  arr_scheduled_at?: number | null;
  arr_actual_at?: number | null;
}

/** Gate-to-gate time. Instants are compared, never local times: those of two airports differ. */
export function blockTime(flight: RecordedTimes, report: FlightStatusReport | null | undefined, distanceM: number): BlockTime {
  const between = (from: number | null | undefined, to: number | null | undefined): BlockTime | null => {
    if (from == null || to == null) return null;
    const minutes = Math.round((to - from) / 60_000);
    return minutes >= 10 && minutes <= 24 * 60 ? { minutes, estimated: false } : null;
  };
  const [dep, arr] = [report?.departure.gateTime, report?.arrival.gateTime];
  return (
    between(flight.dep_actual_at, flight.arr_actual_at) ??
    between(ms(dep?.actual), ms(arr?.actual)) ??
    // Both from the timetable: a late departure whose arrival was not updated yet would shorten the flight.
    between(ms(dep?.scheduled), ms(arr?.scheduled)) ??
    between(flight.dep_scheduled_at, flight.arr_scheduled_at) ??
    (flight.duration_min && flight.duration_min > 0 ? { minutes: flight.duration_min, estimated: false } : { minutes: estimateBlockMinutes(distanceM), estimated: true })
  );
}

/** Share of the flight done, 0 to 1, by the clock; null when it cannot be told. */
export function timeProgress(flight: FlightTiming, report: FlightStatusReport | null | undefined, now: number): number | null {
  const { kind } = flightMoment(flight, report, now);
  if (kind === 'landed' || kind === 'arrived' || kind === 'assumedLanded') return 1;
  if (kind !== 'airborne' && kind !== 'departed' && kind !== 'assumed') return 0;
  const start = ms(report?.departure.runwayTime.actual) ?? departureInstantOf(flight, report);
  const end = ms(report?.arrival.runwayTime.estimated) ?? arrivalInstant(flight, report);
  if (start === null || end === null || end <= start) return null;
  return Math.max(0.03, Math.min(0.97, (now - start) / (end - start)));
}

/** What a passenger looks for at this moment, for the yellow sign: one thing at a time. */
export interface FlightSign {
  kind: 'desk' | 'gate' | 'arrivalGate' | 'belt' | 'terminal' | 'arrivalTerminal';
  value: string;
  terminal: string | null;
  /** The gate it replaces. */
  was: string | null;
}

export interface FlightPlaces {
  depTerminal: string | null;
  depDesk: string | null;
  depGate: string | null;
  arrTerminal: string | null;
  arrGate: string | null;
  arrBelt: string | null;
}

const DESK_CLOSES_MS = 60 * 60_000;

export function flightSign(places: FlightPlaces, moment: FlightMoment, now: number, wasGate: string | null = null): FlightSign | null {
  const { depTerminal, depDesk, depGate, arrTerminal, arrGate, arrBelt } = places;
  const sign = (kind: FlightSign['kind'], value: string | null, terminal: string | null, was: string | null = null): FlightSign | null => (value ? { kind, value, terminal, was } : null);
  switch (moment.kind) {
    case 'cancelled':
    case 'diverted':
      return null;
    case 'before': {
      const early = moment.at !== null && moment.at - now > DESK_CLOSES_MS;
      return (early ? sign('desk', depDesk, depTerminal) : null) ?? sign('gate', depGate, depTerminal, wasGate) ?? sign('desk', depDesk, depTerminal) ?? sign('terminal', depTerminal, null);
    }
    case 'boarding':
    case 'awaiting':
    case 'taxi':
      return sign('gate', depGate, depTerminal, wasGate) ?? sign('terminal', depTerminal, null);
    case 'departed':
    case 'airborne':
    case 'assumed':
      return sign('arrivalGate', arrGate, arrTerminal) ?? sign('arrivalTerminal', arrTerminal, null);
    default:
      return sign('belt', arrBelt, arrTerminal) ?? sign('arrivalGate', arrGate, arrTerminal) ?? sign('arrivalTerminal', arrTerminal, null);
  }
}

/** Remembers the departure gate a new answer replaces, until the flight leaves. */
export function withFormerGate<R extends FlightStatusReport>(before: FlightStatusReport | null | undefined, next: R): R {
  const [old, gate] = [before?.departure.gate ?? null, next.departure.gate];
  const former = before?.formerGate ?? null;
  // Withdrawn for a while, the last known gate is remembered: the one that comes next replaces it.
  if (!gate) return old || former ? { ...next, formerGate: old ?? former } : next;
  const kept = old && old !== gate ? old : former;
  return kept && kept !== gate ? { ...next, formerGate: kept } : next;
}

export type FlightLegName = 'climb' | 'cruise' | 'descent';

/** Where the aircraft of a flight is, whoever said so. */
export interface LivePosition extends LatLon {
  /** When it was there (ms). */
  t: number;
  altitudeFt: number | null;
  groundSpeedKt: number | null;
  trackDeg: number | null;
  onGround: boolean;
  leg: FlightLegName | null;
}

/** Climbing, level or descending; null when the vertical speed does not tell. */
export function legOf(altitudeFt: number | null, verticalRateFpm: number | null | undefined): FlightLegName | null {
  if (verticalRateFpm == null) return null;
  if (verticalRateFpm > 400) return 'climb';
  if (verticalRateFpm < -400) return 'descent';
  return altitudeFt !== null && altitudeFt >= 15_000 ? 'cruise' : null;
}

const AT_AIRPORT_M = 10_000;
const NEAR_AIRPORT_M = 60_000;

/**
 * Whether an aircraft found by its registration can be making this flight: until it has left, it is
 * often still on its previous one, along the same route the other way.
 */
export function isOnItsWay(position: LivePosition, from: LatLon, to: LatLon): boolean {
  const total = distanceM(from, to);
  const [done, left] = [distanceM(from, position), distanceM(position, to)];
  if (done > total + 500_000 || left > total + 500_000) return false;
  if (position.onGround) return done < AT_AIRPORT_M || left < AT_AIRPORT_M;
  if (position.trackDeg === null || done < NEAR_AIRPORT_M || left < NEAR_AIRPORT_M) return true;
  const off = Math.abs(((position.trackDeg - initialBearingDeg(position, to) + 540) % 360) - 180);
  return off <= 100;
}

/** What the position adds to what the provider said: some do not tell the taxiway from the sky. */
export function refineMoment(moment: FlightMoment, position: LivePosition | null, from: LatLon, to: LatLon): FlightMoment {
  if (position && moment.kind === 'assumedLanded') {
    // Overdue, but still coming. On the ground there, it may as well be waiting to fly the leg before:
    // only its trace tells. Close to it, a climb is its next flight.
    if (position.onGround) return moment;
    const left = distanceM(position, to);
    const coming = position.trackDeg !== null && (left >= NEAR_AIRPORT_M ? distanceM(from, position) >= NEAR_AIRPORT_M : position.leg === 'descent');
    return coming ? { kind: 'airborne', at: null, next: null } : moment;
  }
  if (!position || (moment.kind !== 'departed' && moment.kind !== 'airborne' && moment.kind !== 'assumed')) return moment;
  if (!position.onGround) return position.altitudeFt !== null && position.altitudeFt > 500 ? { ...moment, kind: 'airborne' } : moment;
  if (distanceM(position, to) < AT_AIRPORT_M) return { kind: 'landed', at: null, next: null };
  return distanceM(from, position) < AT_AIRPORT_M && moment.kind !== 'airborne' ? { kind: 'taxi', at: null, next: null } : moment;
}
