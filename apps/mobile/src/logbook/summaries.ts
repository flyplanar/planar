import { countriesAlongPath, countryAt, localDateTimeAt, NATURAL_EARTH_COUNTRIES, simplifyPath, summarizeTrack, type LoggedFlight, type TrackSummary } from '@planar/stats';
import { distanceM } from '@planar/shared';
import type { FlightRow } from '@/db/flights';
import { listEndedTracks, loadPoints, saveTrackSummary, type LoggedTrack } from '@/db/tracks';

export interface LogbookEntry extends LoggedTrack {
  stats: TrackSummary;
  countriesFlown: string[];
}

/** Bump when TrackSummary changes, so cached summaries are recomputed. */
const SUMMARY_VERSION = 2;

/** Summary of a track, computed once from its points and cached in the database. */
export async function summaryOf(track: LoggedTrack, points?: Awaited<ReturnType<typeof loadPoints>>): Promise<TrackSummary> {
  if (track.summary) {
    try {
      const cached = JSON.parse(track.summary) as TrackSummary & { v?: number };
      if (cached.v === SUMMARY_VERSION) return cached;
    } catch {
      // Recompute below.
    }
  }
  const stats = summarizeTrack(points ?? (await loadPoints(track.id)));
  await saveTrackSummary(track.id, { ...stats, v: SUMMARY_VERSION });
  return stats;
}

export async function loadLogbook(): Promise<LogbookEntry[]> {
  const tracks = await listEndedTracks();
  const out: LogbookEntry[] = [];
  for (const t of tracks) {
    const points = await loadPoints(t.id);
    const path = simplifyPath(points, 0.1);
    out.push({ ...t, stats: await summaryOf(t, points), countriesFlown: countriesAlongPath(path, NATURAL_EARTH_COUNTRIES) });
  }
  return out;
}

/** Facts used by badges and the yearly recap (local year and hour from the device time zone). */
export function toLoggedFlight(e: LogbookEntry): LoggedFlight {
  const d = new Date(e.started_at);
  const departure = e.dep_lat !== null && e.dep_lon !== null ? { lat: e.dep_lat, lon: e.dep_lon } : null;
  const arrival = e.arr_lat !== null && e.arr_lon !== null ? { lat: e.arr_lat, lon: e.arr_lon } : null;
  const local = departure ? localDateTimeAt(e.started_at, departure) : null;
  return {
    startedAt: e.started_at,
    year: local?.year ?? d.getFullYear(),
    localHour: local?.hour ?? d.getHours(),
    distanceM: e.stats.distanceM,
    airborneS: e.stats.airborneS,
    maxAltitudeM: e.stats.maxAltitudeM,
    timeDilationS: e.stats.timeDilationS,
    from: e.dep_code,
    to: e.arr_code,
    airline: e.airline_name ?? e.carrier,
    aircraftType: e.aircraft_type,
    departureCountry: departure ? countryAt(departure, NATURAL_EARTH_COUNTRIES)?.code ?? null : null,
    arrivalCountry: arrival ? countryAt(arrival, NATURAL_EARTH_COUNTRIES)?.code ?? null : null,
    countriesFlown: e.countriesFlown,
  };
}

/** Convert an imported diary row to recap facts. Route countries are estimated on the great circle. */
export function toImportedLoggedFlight(flight: FlightRow): LoggedFlight {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(flight.departure_date) ? flight.departure_date : '1970-01-01';
  const [yearPart, monthPart, dayPart] = date.split('-').map(Number);
  const origin = { lat: flight.dep_lat, lon: flight.dep_lon };
  const destination = { lat: flight.arr_lat, lon: flight.arr_lon };
  const at = flight.departure_at ?? Date.UTC(yearPart!, monthPart! - 1, dayPart!, 12);
  const local = flight.departure_at === null ? null : localDateTimeAt(at, origin);
  return {
    startedAt: at,
    year: local?.year ?? yearPart!,
    localHour: local?.hour ?? 12,
    distanceM: distanceM(origin, destination),
    airborneS: Math.max(0, flight.duration_min ?? 0) * 60,
    maxAltitudeM: null,
    timeDilationS: 0,
    from: flight.dep_code,
    to: flight.arr_code,
    airline: flight.airline_name ?? flight.carrier,
    aircraftType: flight.aircraft_type,
    departureCountry: countryAt(origin, NATURAL_EARTH_COUNTRIES)?.code ?? null,
    arrivalCountry: countryAt(destination, NATURAL_EARTH_COUNTRIES)?.code ?? null,
    countriesFlown: countriesAlongPath([origin, destination], NATURAL_EARTH_COUNTRIES),
  };
}
