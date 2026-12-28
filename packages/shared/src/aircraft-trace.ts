/**
 * The path an aircraft really flew: positions from the flight's own provider (FlightAware) or from
 * the traces adsb.lol keeps for the day (ODbL), cut to one flight and thinned for the logbook.
 */
import { distanceM, type LatLon } from './geo.ts';
import type { TrackPoint } from './model.ts';

export interface AircraftPosition extends LatLon {
  /** Epoch ms. */
  t: number;
  altitudeFt: number | null;
  groundSpeedKt: number | null;
  trackDeg: number | null;
  /** Said by the source itself; most only give the altitude. */
  leg?: 'climb' | 'cruise' | 'descent';
}

type TraceGet = (url: string, init: { headers: Record<string, string> }) => Promise<{ status: number; json(): Promise<unknown> }>;

export const isPlace = (lat: unknown, lon: unknown): boolean =>
  typeof lat === 'number' && typeof lon === 'number' && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && Number.isFinite(lat) && Number.isFinite(lon);

/** Everything an aircraft reported on the current day; adsb.lol only serves older days as bulk archives. */
export function adsbTraceUrl(icao24: string): string {
  const hex = icao24.trim().toLowerCase();
  if (!/^[0-9a-f]{6}$/.test(hex)) throw new Error('Invalid ICAO 24-bit address');
  return `https://api.adsb.lol/1/trace/full/${hex}`;
}

/** readsb trace: a start time in seconds, then rows of [offset s, lat, lon, baro ft | "ground", kt, track°, …, 10: geometric ft]. */
export function parseAdsbTrace(body: unknown): AircraftPosition[] {
  const { timestamp, trace } = (body ?? {}) as { timestamp?: unknown; trace?: unknown };
  if (typeof timestamp !== 'number' || !Array.isArray(trace)) return [];
  const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
  return trace.flatMap((row: unknown): AircraftPosition[] => {
    if (!Array.isArray(row) || typeof row[0] !== 'number' || !isPlace(row[1], row[2])) return [];
    return [{
      t: Math.round((timestamp + row[0]) * 1000),
      lat: row[1] as number,
      lon: row[2] as number,
      altitudeFt: row[3] === 'ground' ? 0 : (number(row[10]) ?? number(row[3])),
      groundSpeedKt: number(row[4]),
      trackDeg: number(row[5]),
    }];
  });
}

export async function fetchAdsbTrace(icao24: string, get: TraceGet): Promise<AircraftPosition[]> {
  const response = await get(adsbTraceUrl(icao24), { headers: { Accept: 'application/json' } });
  if (response.status === 204 || response.status === 404) return [];
  if (response.status < 200 || response.status >= 300) throw new Error(`adsb.lol trace failed (${response.status})`);
  return parseAdsbTrace(await response.json());
}

/** An aircraft is only heard near receivers: the first and last fixes can be this far from the airports. */
const END_TOLERANCE_M = 150_000;
const MARGIN_MS = 20 * 60_000;

/**
 * The part of a day's positions that is this flight, or null when it does not join both airports:
 * a path cut half-way would shorten the flight in the logbook.
 */
export function flightTrace(
  positions: readonly AircraftPosition[],
  flight: { departure: LatLon; arrival: LatLon; departureAt: number; arrivalAt: number },
): AircraftPosition[] | null {
  let last = -Infinity;
  const mine = [...positions]
    .sort((a, b) => a.t - b.t)
    .filter((p) => p.t >= flight.departureAt - MARGIN_MS && p.t <= flight.arrivalAt + MARGIN_MS && p.t > last && ((last = p.t), true));
  if (mine.length < 10) return null;
  // Never more tolerant than a third of the way: a short hop must really leave and arrive.
  const tolerance = Math.min(END_TOLERANCE_M, distanceM(flight.departure, flight.arrival) / 3);
  if (distanceM(mine[0]!, flight.departure) > tolerance || distanceM(mine.at(-1)!, flight.arrival) > tolerance) return null;
  return mine;
}

const FT = 0.3048;
const KT = 1852 / 3600;

/** Logbook points of a flown path: at most `max`, evenly spread in time, first and last kept. */
export function traceTrackPoints(positions: readonly AircraftPosition[], max = 1500): TrackPoint[] {
  const step = Math.max(1, (positions.length - 1) / (max - 1));
  const kept = positions.length <= max ? positions : Array.from({ length: max }, (_, i) => positions[Math.min(positions.length - 1, Math.round(i * step))]!);
  return kept.map((p) => ({
    t: p.t,
    lat: p.lat,
    lon: p.lon,
    altGnssM: p.altitudeFt === null ? null : p.altitudeFt * FT,
    groundSpeedMps: p.groundSpeedKt === null ? null : p.groundSpeedKt * KT,
    trackDeg: p.trackDeg,
    verticalSpeedMps: null,
    pressureHpa: null,
    horizontalAccuracyM: null,
    source: 'imported' as const,
    phase: 'unknown' as const,
  }));
}
