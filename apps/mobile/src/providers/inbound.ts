/** The flight the aircraft makes just before the user's, kept in memory only. */
import { allowsOtherLiveSources, fetchInbound, inboundImpact, type FlightStatusReport, type InboundFlight } from '@planar/shared';
import { getFlightStatus } from '@/db/flight-status';
import type { FlightRow } from '@/db/flights';
import { isResting, withProvider } from './flight-status';
import { loadTrackedAircraft } from './incoming-aircraft';

/** AeroDataBox counts two units a request, on plans that give a few hundred a month. */
const FRESH_MS = { flightaware: 10 * 60_000, other: 25 * 60_000 };
/** Before that, the aircraft still has other flights to make and its previous one means little. */
export const INBOUND_HOURS = 14;

const cache = new Map<string, { at: number; value: InboundFlight | null }>();
const requests = new Map<string, Promise<InboundFlight | null>>();

export function clearInboundMemoryCache(): void {
  cache.clear();
  requests.clear();
}

const LEFT = new Set<FlightStatusReport['status']>(['departed', 'airborne', 'landed', 'arrived', 'diverted', 'cancelled']);

/** Whether the previous flight of the aircraft still says something about this one. */
export function inboundMatters(report: FlightStatusReport | null | undefined, now: number): report is FlightStatusReport {
  if (!report || LEFT.has(report.status) || (!report.aircraft?.registration && !report.refs?.inbound)) return false;
  const { actual, estimated, scheduled } = report.departure.gateTime;
  const departure = Date.parse(actual ?? estimated ?? scheduled ?? '');
  return departure > now && departure - now <= INBOUND_HOURS * 3_600_000;
}

/** Null when the provider does not know it. A recent answer is reused, also by the Live Activity. */
export function loadInbound(flight: FlightRow, report: FlightStatusReport, { force = false } = {}): Promise<InboundFlight | null> {
  const known = cache.get(flight.id);
  if (known && !force && Date.now() - known.at < (report.provider === 'flightaware' ? FRESH_MS.flightaware : FRESH_MS.other)) return Promise.resolve(known.value);
  const running = requests.get(flight.id);
  if (running) return running;
  const request = ask(flight, report)
    .then((value) => {
      cache.set(flight.id, { at: Date.now(), value });
      return value;
    })
    .finally(() => requests.delete(flight.id));
  requests.set(flight.id, request);
  return request;
}

async function ask(flight: FlightRow, report: FlightStatusReport): Promise<InboundFlight | null> {
  const { provider } = report;
  if (isResting(provider)) return cache.get(flight.id)?.value ?? null;
  const found = await withProvider(provider, ({ key, gateway, get }) => fetchInbound(report, { key, gateway, date: flight.departure_date }, get));
  if (!found || found.position || !['departed', 'airborne'].includes(found.report.status) || !allowsOtherLiveSources(report)) return found;
  // AeroDataBox does not always know where the aircraft is: public ADS-B does more often.
  const seen = await loadTrackedAircraft({ registration: report.aircraft?.registration }).catch(() => null);
  if (!seen) return found;
  return {
    ...found,
    position: {
      t: seen.fetchedAt - (seen.positionAgeSeconds ?? 0) * 1000,
      lat: seen.latitude,
      lon: seen.longitude,
      altitudeFt: seen.altitudeFt,
      groundSpeedKt: seen.groundSpeedKt,
      trackDeg: null,
    },
  };
}

/** What the previous flight means for this one, from what is already known or one request. */
export async function inboundImpactOf(flight: FlightRow) {
  const report = await getFlightStatus(flight.id);
  if (!inboundMatters(report, Date.now())) return null;
  const inbound = await loadInbound(flight, report).catch(() => null);
  return inbound ? { inbound, impact: inboundImpact(inbound.report, report) } : null;
}
