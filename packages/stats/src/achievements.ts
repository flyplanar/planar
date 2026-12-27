/**
 * Badges and yearly recap of the logbook (J5). Pure functions of per-flight facts computed by
 * the app (summaries + route), so they are deterministic and testable.
 */
import { aircraftModel, seatPosition, type SeatPosition } from './aircraft.ts';
import { EARTH_EQUATOR_CIRCUMFERENCE, EARTH_MOON_MEAN_DISTANCE } from './constants.ts';

export interface LoggedFlight {
  /** Start of the recording (ms since epoch); badges are dated with the flight that earned them. */
  startedAt: number;
  /** Local calendar year and hour of the start (from the device time zone). */
  year: number;
  localHour: number;
  distanceM: number;
  airborneS: number;
  maxAltitudeM: number | null;
  timeDilationS: number;
  /** Departure and arrival airport codes when the flight is known. */
  from: string | null;
  to: string | null;
  airline?: string | null;
  aircraftType?: string | null;
  departureCountry?: string | null;
  arrivalCountry?: string | null;
  countriesFlown?: readonly string[];
  /** Minutes late on arrival (negative: early), when the real times are known. */
  delayMin?: number | null;
  /** Local calendar date, "YYYY-MM-DD". */
  date?: string;
  registration?: string | null;
  seat?: string | null;
}

/** Something counted, the most frequent first. */
export interface Tally {
  name: string;
  count: number;
}

/** Airlines and airports count a flight as on time up to this delay. */
export const ON_TIME_MIN = 15;

export type BadgeId =
  | 'first-flight'
  | 'flights-10'
  | 'flights-25'
  | 'flights-50'
  | 'flights-100'
  | 'long-haul'
  | 'ultra-long-haul'
  | 'marathon'
  | 'high-flyer'
  | 'night-owl'
  | 'airports-10'
  | 'airports-25'
  | 'around-the-world'
  | 'to-the-moon'
  | 'time-traveller';

export interface Badge {
  id: BadgeId;
  /** When it was earned (the start of the flight that crossed the threshold), or null. */
  earnedAt: number | null;
  /** 0–1 progress towards the threshold. */
  progress: number;
  /** Current value and target, in the badge's own unit (flights, m, s, ns, airports). */
  value: number;
  target: number;
}

interface Rule {
  id: BadgeId;
  target: number;
  /** Running value after each flight (flights in chronological order). */
  measure: (acc: Acc, f: LoggedFlight) => number;
}

interface Acc {
  flights: number;
  distanceM: number;
  dilationS: number;
  airports: Set<string>;
  maxDistanceM: number;
  maxAirborneS: number;
  maxAltitudeM: number;
  nightFlights: number;
}

export const LONG_HAUL_M = 5_500_000;
export const ULTRA_LONG_HAUL_M = 12_000_000;

const RULES: Rule[] = [
  { id: 'first-flight', target: 1, measure: (a) => a.flights },
  { id: 'flights-10', target: 10, measure: (a) => a.flights },
  { id: 'flights-25', target: 25, measure: (a) => a.flights },
  { id: 'flights-50', target: 50, measure: (a) => a.flights },
  { id: 'flights-100', target: 100, measure: (a) => a.flights },
  { id: 'long-haul', target: LONG_HAUL_M, measure: (a) => a.maxDistanceM },
  { id: 'ultra-long-haul', target: ULTRA_LONG_HAUL_M, measure: (a) => a.maxDistanceM },
  { id: 'marathon', target: 12 * 3600, measure: (a) => a.maxAirborneS },
  { id: 'high-flyer', target: 12_000, measure: (a) => a.maxAltitudeM },
  { id: 'night-owl', target: 1, measure: (a) => a.nightFlights },
  { id: 'airports-10', target: 10, measure: (a) => a.airports.size },
  { id: 'airports-25', target: 25, measure: (a) => a.airports.size },
  { id: 'around-the-world', target: EARTH_EQUATOR_CIRCUMFERENCE.value, measure: (a) => a.distanceM },
  { id: 'to-the-moon', target: EARTH_MOON_MEAN_DISTANCE.value, measure: (a) => a.distanceM },
  { id: 'time-traveller', target: 1e-6, measure: (a) => a.dilationS },
];

/** A departure from 22:00 through 04:59 at the origin airport is a night flight. */
const isNight = (f: LoggedFlight) => f.localHour >= 22 || f.localHour < 5;

export function computeBadges(flights: readonly LoggedFlight[]): Badge[] {
  const ordered = [...flights].sort((a, b) => a.startedAt - b.startedAt);
  const acc: Acc = {
    flights: 0,
    distanceM: 0,
    dilationS: 0,
    airports: new Set(),
    maxDistanceM: 0,
    maxAirborneS: 0,
    maxAltitudeM: 0,
    nightFlights: 0,
  };
  const earned = new Map<BadgeId, number>();
  const values = new Map<BadgeId, number>();
  for (const f of ordered) {
    acc.flights++;
    acc.distanceM += f.distanceM;
    acc.dilationS += f.timeDilationS;
    if (f.from) acc.airports.add(f.from);
    if (f.to) acc.airports.add(f.to);
    acc.maxDistanceM = Math.max(acc.maxDistanceM, f.distanceM);
    acc.maxAirborneS = Math.max(acc.maxAirborneS, f.airborneS);
    acc.maxAltitudeM = Math.max(acc.maxAltitudeM, f.maxAltitudeM ?? 0);
    if (isNight(f)) acc.nightFlights++;
    for (const r of RULES) {
      const v = r.measure(acc, f);
      values.set(r.id, v);
      if (!earned.has(r.id) && v >= r.target) earned.set(r.id, f.startedAt);
    }
  }
  return RULES.map((r) => {
    const value = values.get(r.id) ?? 0;
    return { id: r.id, earnedAt: earned.get(r.id) ?? null, value, target: r.target, progress: Math.min(1, Math.max(0, value / r.target)) };
  });
}

export interface YearRecap {
  year: number;
  flights: number;
  distanceM: number;
  airborneS: number;
  /** Distinct airports visited (departure or arrival). */
  airports: number;
  /** Most flown route ("CDG–JFK", direction ignored) and its count, if any route repeats or is known. */
  topRoute: { route: string; count: number } | null;
  longest: LoggedFlight | null;
  earthLaps: number;
  /** Badges first earned this year. */
  badges: BadgeId[];
  countriesFlown: number;
  countriesVisited: number;
  nightFlights: number;
  companies: string[];
  aircraftTypes: string[];
  shortest: LoggedFlight | null;
  favoriteAirport: { code: string; count: number } | null;
  /** Time lost to delays; flights that arrive early do not make up for the late ones. Null without any real time. */
  delays: { flights: number; lostMin: number; onTime: number; worst: LoggedFlight | null } | null;
  /** Types under the catalogue's names when they are known ("A320neo"), else as they were saved. */
  topAircraft: Tally | null;
  /** The aircraft flown most often, when one was flown more than once. */
  topRegistration: (Tally & { aircraft: string | null }) | null;
  registrations: number;
  topAirline: Tally | null;
  /** Null without any seat whose position is known. */
  seats: Record<SeatPosition, number> | null;
  /** `name` is a date, "YYYY-MM-DD". */
  busiestDay: Tally | null;
  /** `name` is a month, "YYYY-MM". */
  busiestMonth: Tally | null;
}

const aircraftName = (f: LoggedFlight) => aircraftModel(f.aircraftType)?.label ?? (f.aircraftType?.trim() || null);

/** The most frequent of the names; on a tie, the one met first. */
function top(names: readonly (string | null | undefined)[]): Tally | null {
  const counts = new Map<string, number>();
  for (const name of names) if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  let best: Tally | null = null;
  for (const [name, count] of counts) if (!best || count > best.count) best = { name, count };
  return best;
}

function countSeats(flights: readonly LoggedFlight[]): YearRecap['seats'] {
  const seats = { window: 0, middle: 0, aisle: 0 };
  for (const f of flights) {
    const position = seatPosition(f.seat, aircraftModel(f.aircraftType)?.wide ?? false);
    if (position) seats[position]++;
  }
  return seats.window + seats.middle + seats.aisle ? seats : null;
}

export function yearsWithFlights(flights: readonly LoggedFlight[]): number[] {
  return [...new Set(flights.map((f) => f.year))].sort((a, b) => b - a);
}

export function yearRecap(flights: readonly LoggedFlight[], year: number): YearRecap {
  const mine = flights.filter((f) => f.year === year);
  const airports = new Set<string>();
  const routes = new Map<string, number>();
  const visited = new Map<string, number>();
  const companies = new Set<string>();
  const aircraftTypes = new Set<string>();
  const countriesFlown = new Set<string>();
  let longest: LoggedFlight | null = null;
  let shortest: LoggedFlight | null = null;
  let nightFlights = 0;
  for (const f of mine) {
    if (f.from) airports.add(f.from);
    if (f.to) airports.add(f.to);
    if (f.from) visited.set(f.from, (visited.get(f.from) ?? 0) + 1);
    if (f.to) visited.set(f.to, (visited.get(f.to) ?? 0) + 1);
    if (f.departureCountry) countriesFlown.add(f.departureCountry);
    if (f.arrivalCountry) countriesFlown.add(f.arrivalCountry);
    for (const code of f.countriesFlown ?? []) countriesFlown.add(code);
    if (f.airline?.trim()) companies.add(f.airline.trim());
    const aircraft = aircraftName(f);
    if (aircraft) aircraftTypes.add(aircraft);
    if (isNight(f)) nightFlights++;
    if (f.from && f.to) {
      const key = [f.from, f.to].sort().join('–');
      routes.set(key, (routes.get(key) ?? 0) + 1);
    }
    if (!longest || f.distanceM > longest.distanceM) longest = f;
    if (!shortest || f.distanceM < shortest.distanceM) shortest = f;
  }
  let topRoute: YearRecap['topRoute'] = null;
  for (const [route, count] of routes) if (!topRoute || count > topRoute.count || (count === topRoute.count && route < topRoute.route)) topRoute = { route, count };
  // Newest first, so a tie goes to the most recent.
  const recent = [...mine].sort((a, b) => b.startedAt - a.startedAt);
  const registrations = recent.map((f) => f.registration?.trim().toUpperCase() || null);
  const topRegistration = top(registrations);
  const distanceM = mine.reduce((s, f) => s + f.distanceM, 0);
  let favoriteAirport: YearRecap['favoriteAirport'] = null;
  for (const [code, count] of visited) {
    if (!favoriteAirport || count > favoriteAirport.count || (count === favoriteAirport.count && code < favoriteAirport.code)) favoriteAirport = { code, count };
  }
  const timed = mine.filter((f) => typeof f.delayMin === 'number');
  const late = (f: LoggedFlight | null) => Math.max(0, f?.delayMin ?? 0);
  // Badges are earned across all years: keep those whose earning flight is in this year.
  const inYear = new Set(mine.map((f) => f.startedAt));
  const badges = computeBadges(flights)
    .filter((b) => b.earnedAt !== null && inYear.has(b.earnedAt))
    .map((b) => b.id);
  return {
    year,
    flights: mine.length,
    distanceM,
    airborneS: mine.reduce((s, f) => s + f.airborneS, 0),
    airports: airports.size,
    topRoute,
    longest,
    earthLaps: distanceM / EARTH_EQUATOR_CIRCUMFERENCE.value,
    badges,
    countriesFlown: countriesFlown.size,
    countriesVisited: new Set(mine.flatMap((f) => [f.departureCountry, f.arrivalCountry].filter((code): code is string => !!code))).size,
    nightFlights,
    companies: [...companies].sort((a, b) => a.localeCompare(b)),
    aircraftTypes: [...aircraftTypes].sort((a, b) => a.localeCompare(b)),
    shortest,
    favoriteAirport,
    delays: timed.length
      ? {
          flights: timed.length,
          lostMin: timed.reduce((sum, f) => sum + late(f), 0),
          onTime: timed.filter((f) => late(f) < ON_TIME_MIN).length,
          worst: timed.reduce<LoggedFlight | null>((worst, f) => (late(f) > late(worst) ? f : worst), null),
        }
      : null,
    topAircraft: top(recent.map(aircraftName)),
    topRegistration:
      topRegistration && topRegistration.count > 1
        ? { ...topRegistration, aircraft: aircraftName(recent[registrations.indexOf(topRegistration.name)]!) }
        : null,
    registrations: new Set(registrations.filter(Boolean)).size,
    topAirline: top(recent.map((f) => f.airline?.trim())),
    seats: countSeats(mine),
    busiestDay: top(recent.map((f) => f.date)),
    busiestMonth: top(recent.map((f) => f.date?.slice(0, 7))),
  };
}
