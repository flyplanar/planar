/**
 * The flight an aircraft makes just before the user's: where it is now, and whether it explains a
 * late departure. Always from the provider of the user's own flight (see `allowsOtherLiveSources`).
 */
import { AERODATABOX_GATEWAY_CONFIG, aeroDataBoxReport, assertAeroDataBoxOk, type AeroDataBoxGateway, type FlightStatusReport, type RawAeroDataBoxFlight, type StatusFetch } from './aerodatabox.ts';
import { isPlace, type AircraftPosition } from './aircraft-trace.ts';
import { fetchFlightAwareById, fetchFlightAwarePosition } from './flightaware.ts';

export interface InboundFlight {
  report: FlightStatusReport;
  /** Last known position while it is flying. */
  position: AircraftPosition | null;
  /** Set when the position comes from elsewhere than the provider of the report. */
  positionSource?: 'adsb.lol';
}

const ms = (iso: string | null | undefined): number | null => {
  const at = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(at) ? at : null;
};
const best = (t: { scheduled: string | null; estimated: string | null; actual: string | null }) => ms(t.actual) ?? ms(t.estimated) ?? ms(t.scheduled);

/** Best known arrival of the previous flight. */
export const inboundArrival = (report: FlightStatusReport): number | null => best(report.arrival.gateTime) ?? ms(report.arrival.runwayTime.actual);

const FLYING = new Set(['departed', 'airborne']);

export async function fetchInbound(
  report: FlightStatusReport,
  options: { key: string; gateway?: AeroDataBoxGateway; date: string; now?: number },
  get: StatusFetch,
): Promise<InboundFlight | null> {
  const now = options.now ?? Date.now();
  if (report.provider === 'flightaware') {
    const id = report.refs?.inbound;
    const previous = id ? await fetchFlightAwareById(options.key, id, get, now) : null;
    if (!id || !previous) return null;
    return { report: previous, position: FLYING.has(previous.status) ? await fetchFlightAwarePosition(options.key, id, get).catch(() => null) : null };
  }
  const registration = report.aircraft?.registration;
  if (report.provider !== 'aerodatabox' || !registration) return null;

  const g = AERODATABOX_GATEWAY_CONFIG[options.gateway ?? 'rapidapi'];
  const dayBefore = new Date(Date.parse(`${options.date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  // The first flight of the morning follows one of the evening before.
  for (const date of [options.date, dayBefore]) {
    const url = `${g.base}/flights/reg/${encodeURIComponent(registration)}/${date}?withAircraftImage=false&withLocation=true&dateLocalRole=Both`;
    const res = await get(url, { headers: { Accept: 'application/json', ...g.headers(options.key.trim()) } });
    if (res.status === 204 || res.status === 404) continue;
    assertAeroDataBoxOk(res.status);
    const found = previousLeg((await res.json()) as RawAeroDataBoxFlight[] | null, report, now);
    if (found) return found;
  }
  return null;
}

/** The last flight of the aircraft that lands where the user's leaves, and leaves before it does. */
export function previousLeg(flights: readonly RawAeroDataBoxFlight[] | null, next: FlightStatusReport, now: number): InboundFlight | null {
  const departure = ms(next.departure.gateTime.scheduled);
  if (!Array.isArray(flights) || departure === null) return null;
  const here = (e: FlightStatusReport['arrival']) => (!!e.iata && e.iata === next.departure.iata) || (!!e.airport && e.airport === next.departure.airport);
  const legs = (flights as RawAeroDataBoxFlight[])
    .map((raw) => ({ raw, report: aeroDataBoxReport(raw, now) }))
    .filter(({ report }) => here(report.arrival) && report.status !== 'cancelled' && (ms(report.departure.gateTime.scheduled) ?? Infinity) < departure)
    .sort((a, b) => (ms(b.report.departure.gateTime.scheduled) ?? 0) - (ms(a.report.departure.gateTime.scheduled) ?? 0));
  const leg = legs[0];
  if (!leg) return null;
  const at = leg.raw.location;
  const t = Date.parse(at?.reportedAtUtc?.replace(' ', 'T') ?? '');
  const position = at && FLYING.has(leg.report.status) && isPlace(at.lat, at.lon)
    ? { t: Number.isFinite(t) ? t : now, lat: at.lat!, lon: at.lon!, altitudeFt: at.altitude?.feet ?? null, groundSpeedKt: at.groundSpeed?.kt ?? null, trackDeg: at.trueTrack?.deg ?? null }
    : null;
  return { report: leg.report, position };
}

/** Minutes a jet needs at the gate between two flights: under it, a late arrival is passed on. */
export const TURNAROUND_MIN = 40;

export interface InboundImpact {
  /** Minutes on the ground between the aircraft's arrival and the scheduled departure (may be negative). */
  groundMin: number;
  /** Minutes the previous flight is late on arrival, never below zero. */
  lateMin: number;
  /** late: explains a delay already announced; risk: likely to cause one; fine: enough time left. */
  kind: 'late' | 'risk' | 'fine';
  /** Earliest departure the aircraft allows, when it is after the timetable. */
  earliestDeparture: number | null;
}

/** What the previous flight means for the user's own. */
export function inboundImpact(inbound: FlightStatusReport, next: FlightStatusReport): InboundImpact | null {
  const arrival = inboundArrival(inbound);
  const scheduled = ms(next.departure.gateTime.scheduled);
  if (arrival === null || scheduled === null) return null;
  const planned = ms(inbound.arrival.gateTime.scheduled);
  const lateMin = planned === null ? Math.max(0, inbound.arrivalDelayMinutes ?? 0) : Math.max(0, Math.round((arrival - planned) / 60_000));
  const groundMin = Math.round((scheduled - arrival) / 60_000);
  const short = groundMin < TURNAROUND_MIN && lateMin >= 5;
  const announced = (next.delayMinutes ?? 0) >= 5;
  return {
    groundMin,
    lateMin,
    kind: short ? (announced ? 'late' : 'risk') : 'fine',
    earliestDeparture: short ? arrival + TURNAROUND_MIN * 60_000 : null,
  };
}
