/**
 * Every flight of the logbook in one list: past flights of the Flights tab (manual, scanned or
 * imported), flights with a recorded track, and tracks that are not linked to any flight.
 * A real track linked to a flight is folded into that flight, so nothing is listed twice.
 * Simulations stay listed but carry no recap facts and no globe geometry.
 */
import { isFlightOver, localDateString, recordedDelay, type FlightLeg, type LatLon } from '@planar/shared';
import { yearRecap, type LoggedFlight, type YearRecap } from '@planar/stats';
import { getAppDb } from '@/db/app-db';
import { getFlightStatus } from '@/db/flight-status';
import { airlineBrandName, displayFlightNumber } from '@/db/airlines';
import type { FlightRow } from '@/db/flights';
import { linkConnections, type Linkable } from './connections';
import { prunePathCache, simplifiedPath } from './map-data';
import { loadLogbook, toImportedLoggedFlight, toLoggedFlight, type LogbookEntry } from './summaries';

/** Year value meaning "every year" in the selector and the recap. */
export const ALL_YEARS = 0;

/** Typical jet cruise ground speed (m/s) and climb and descent allowance (s), for flights saved without a duration. */
const CRUISE_MPS = 230;
const CLIMB_DESCENT_S = 20 * 60;

/** Points per recorded path kept for the globe, which redraws every frame while it turns. */
const GLOBE_POINTS = 120;

export interface JournalAirport {
  code: string;
  lat: number;
  lon: number;
}

export interface JournalItem extends Linkable {
  key: string;
  kind: 'flight' | 'track';
  /** Flight id for flights, track id for tracks. */
  id: string;
  /** Real recorded track shown with this item, if any. */
  trackId: string | null;
  from: string | null;
  to: string | null;
  /** Stored carrier code retained for unambiguous ICAO logo lookup. */
  carrierCode: string | null;
  flightNumber: string | null;
  /** Local calendar date, "YYYY-MM-DD". */
  date: string;
  year: number;
  /** 0 (January) to 11. */
  month: number;
  distanceM: number;
  simulated: boolean;
  /** Recap facts; null for simulations, which stay out of the stats. */
  logged: LoggedFlight | null;
  /** Globe geometry: the recorded path when there is one, else both airports. Empty for simulations. */
  path: LatLon[];
  airports: JournalAirport[];
}

/**
 * Flights that are over (the same rule as the Flights tab, which they leave), plus any flight that
 * already has a real recorded track. Flights from yesterday on are checked one by one, so an
 * overnight flight still in the air stays out of the logbook. A cancelled flight was not flown,
 * unless a track says otherwise.
 */
async function listLoggedFlights(now: Date): Promise<FlightRow[]> {
  const db = await getAppDb();
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const since = localDateString(yesterday);
  const [settled, recent] = await Promise.all([
    db.getAllAsync<FlightRow>(
      `SELECT * FROM flights
        WHERE (departure_date < ? AND cancelled_at IS NULL)
           OR id IN (SELECT flight_id FROM tracks WHERE ended_at IS NOT NULL AND simulated = 0 AND flight_id IS NOT NULL)`,
      [since],
    ),
    db.getAllAsync<FlightRow>('SELECT * FROM flights WHERE departure_date >= ? AND cancelled_at IS NULL', [since]),
  ]);
  const known = new Set(settled.map((f) => f.id));
  const over = await Promise.all(
    recent
      .filter((f) => !known.has(f.id))
      .map(async (f) => (isFlightOver(f, await getFlightStatus(f.id).catch(() => null), now) ? f : null)),
  );
  return [...settled, ...over.filter((f): f is FlightRow => f !== null)];
}

const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

function thin<T>(path: readonly T[], max: number): T[] {
  if (path.length <= max) return [...path];
  const step = (path.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => path[Math.round(i * step)]!);
}

function calendar(date: string): { year: number; month: number } {
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) - 1 };
}

async function trackItem(entry: LogbookEntry): Promise<JournalItem> {
  const date = localDateString(new Date(entry.started_at));
  const { year, month } = calendar(date);
  const simulated = entry.simulated !== 0;
  const path = simulated ? [] : await simplifiedPath(entry.id);
  const airports: JournalAirport[] = [];
  if (!simulated && entry.dep_code && entry.dep_lat !== null && entry.dep_lon !== null) {
    airports.push({ code: entry.dep_code, lat: entry.dep_lat, lon: entry.dep_lon });
  }
  if (!simulated && entry.arr_code && entry.arr_lat !== null && entry.arr_lon !== null) {
    airports.push({ code: entry.arr_code, lat: entry.arr_lat, lon: entry.arr_lon });
  }
  return {
    key: `track:${entry.id}`,
    kind: 'track',
    id: entry.id,
    trackId: simulated ? null : entry.id,
    from: entry.dep_code,
    to: entry.arr_code,
    carrierCode: null,
    flightNumber: null,
    date,
    sortAt: entry.started_at,
    year,
    month,
    distanceM: entry.stats.distanceM,
    simulated,
    leg: null,
    connection: null,
    logged: simulated ? null : { ...toLoggedFlight(entry), year, date },
    path: path.length > 1 ? thin(path, GLOBE_POINTS) : [],
    airports,
  };
}

const plannedLegOf = ({ departure_date, dep_ident, arr_ident, departure_at, duration_min }: FlightRow): FlightLeg => ({ departure_date, dep_ident, arr_ident, departure_at, duration_min });

/** The flight's real times when they are known, else the ones it was saved with. */
function legOf(flight: FlightRow): FlightLeg {
  const { dep_actual_at: left, arr_actual_at: landed } = flight;
  const planned = plannedLegOf(flight);
  return left !== null && landed !== null && landed > left ? { ...planned, departure_at: left, duration_min: (landed - left) / 60_000 } : planned;
}

async function flightItem(flight: FlightRow, track: LogbookEntry | null): Promise<JournalItem> {
  const date = isDate(flight.departure_date) ? flight.departure_date : localDateString(new Date(flight.created_at));
  const { year, month } = calendar(date);
  const base = track ? toLoggedFlight(track) : toImportedLoggedFlight(flight);
  // A diary or a manual entry often has no duration: estimate one rather than count zero.
  const airborneS = base.airborneS > 0 ? base.airborneS : Math.round(base.distanceM / CRUISE_MPS + CLIMB_DESCENT_S);
  const recorded = track ? await simplifiedPath(track.id) : [];
  const flightNumber = await displayFlightNumber({ carrier: flight.carrier, number: flight.number });
  const airline = (await airlineBrandName(flight.carrier)) ?? base.airline;
  const ends: LatLon[] = [
    { lat: flight.dep_lat, lon: flight.dep_lon },
    { lat: flight.arr_lat, lon: flight.arr_lon },
  ];
  return {
    key: `flight:${flight.id}`,
    kind: 'flight',
    id: flight.id,
    trackId: track?.id ?? null,
    from: flight.dep_code,
    to: flight.arr_code,
    carrierCode: flight.carrier,
    flightNumber,
    date,
    sortAt: flight.departure_at ?? track?.started_at ?? new Date(year, month, Number(date.slice(8, 10)), 12).getTime(),
    year,
    month,
    distanceM: base.distanceM,
    simulated: false,
    leg: legOf(flight),
    planned: plannedLegOf(flight),
    connection: null,
    logged: { ...base, airborneS, year, date, airline, registration: flight.registration, seat: flight.seat, delayMin: recordedDelay(flight) },
    path: recorded.length > 1 ? thin(recorded, GLOBE_POINTS) : ends,
    airports: [
      { code: flight.dep_code, lat: flight.dep_lat, lon: flight.dep_lon },
      { code: flight.arr_code, lat: flight.arr_lat, lon: flight.arr_lon },
    ],
  };
}

/** The whole journal, most recent first. */
export async function loadJournal(now = new Date()): Promise<JournalItem[]> {
  const [entries, flights] = await Promise.all([loadLogbook(), listLoggedFlights(now)]);
  prunePathCache(new Set(entries.map((e) => e.id)));
  const flightIds = new Set(flights.map((f) => f.id));
  // One real track per flight: the longest, if tracking was ever split in two.
  const realByFlight = new Map<string, LogbookEntry>();
  const items: JournalItem[] = [];
  for (const entry of entries) {
    if (!entry.simulated && entry.flight_id && flightIds.has(entry.flight_id)) {
      const current = realByFlight.get(entry.flight_id);
      if (!current || entry.stats.distanceM > current.stats.distanceM) realByFlight.set(entry.flight_id, entry);
      continue;
    }
    items.push(await trackItem(entry));
  }
  for (const flight of flights) items.push(await flightItem(flight, realByFlight.get(flight.id) ?? null));
  return linkConnections(items.sort((a, b) => b.sortAt - a.sortAt));
}

/** Recap facts of every real flight, for badges. */
export function loggedFlights(items: readonly JournalItem[]): LoggedFlight[] {
  return items.flatMap((item) => (item.logged ? [item.logged] : []));
}

/** Years with at least one listed flight, most recent first. */
export function journalYears(items: readonly JournalItem[]): number[] {
  return [...new Set(items.map((item) => item.year))].sort((a, b) => b - a);
}

/** Items of one year, or all of them for ALL_YEARS. */
export function itemsOfYear(items: readonly JournalItem[], year: number): JournalItem[] {
  return year === ALL_YEARS ? [...items] : items.filter((item) => item.year === year);
}

/**
 * Recap of one year, or of every year for ALL_YEARS. Badges are still earned over the whole
 * history: only those earned by a flight of the selection are listed.
 */
export function journalRecap(items: readonly JournalItem[], year: number): YearRecap {
  const flights = loggedFlights(items);
  return year === ALL_YEARS ? yearRecap(flights.map((f) => ({ ...f, year: ALL_YEARS })), ALL_YEARS) : yearRecap(flights, year);
}
