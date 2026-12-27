/** The flight the aircraft makes just before the user's, kept in memory only. */
import { allowsOtherLiveSources, fetchInbound, fetchPlanarInstanceInbound, inboundImpact, type FlightStatusReport, type InboundFlight } from '@planar/shared';
import { getFlightStatus } from '@/db/flight-status';
import type { FlightRow } from '@/db/flights';
import { NetworkRequestError } from '@/network/request';
import { isResting, statusQueryOf, withProvider } from './flight-status';
import { loadTrackedAircraft } from './incoming-aircraft';

/** AeroDataBox counts two units a request, on plans that give a few hundred a month. An instance has its own cache. */
const FRESH_MS = { aerodatabox: 25 * 60_000, other: 10 * 60_000 };
/** A request that failed was often billed all the same: it is not sent again every minute. */
const RETRY_MS = 10 * 60_000;
/** Before that, the aircraft still has other flights to make and its previous one means little. */
export const INBOUND_HOURS = 14;

const cache = new Map<string, { until: number; value: InboundFlight | null }>();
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

/** An answer only holds for the provider and the aircraft it was given for: two sources are never combined. */
const keyOf = (flight: FlightRow, report: FlightStatusReport) => [flight.id, report.provider, report.source, report.refs?.inbound ?? report.aircraft?.registration].join('|');

/** Null when the provider does not know it. A recent answer is reused, also by the Live Activity. */
export function loadInbound(flight: FlightRow, report: FlightStatusReport): Promise<InboundFlight | null> {
  const key = keyOf(flight, report);
  const known = cache.get(key);
  if (known && Date.now() < known.until) return Promise.resolve(known.value);
  const running = requests.get(key);
  if (running) return running;
  if (isResting(report.provider)) return Promise.resolve(known?.value ?? null);
  const request = ask(flight, report)
    .then((value) => {
      cache.set(key, { until: Date.now() + (report.provider === 'aerodatabox' ? FRESH_MS.aerodatabox : FRESH_MS.other), value });
      return value;
    })
    .catch((error: unknown) => {
      // Without a connection nothing left, so nothing was billed.
      if (!(error instanceof NetworkRequestError && error.kind === 'unavailable')) cache.set(key, { until: Date.now() + RETRY_MS, value: known?.value ?? null });
      throw error;
    })
    .finally(() => requests.delete(key));
  requests.set(key, request);
  return request;
}

async function ask(flight: FlightRow, report: FlightStatusReport): Promise<InboundFlight | null> {
  const found = await withProvider(report.provider, ({ key, gateway, instanceUrl, get }) =>
    report.provider === 'instance'
      ? fetchPlanarInstanceInbound({ key, instanceUrl, ...statusQueryOf(flight) }, get)
      : fetchInbound(report, { key, gateway, date: flight.departure_date }, get),
    { secondary: true },
  );
  // The instance may have switched to another provider since: two sources are never combined.
  if (found && found.report.source !== report.source) return null;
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
    positionSource: 'adsb.lol',
  };
}

/** What the previous flight means for this one, from what is already known or, unless `cached`, one request. */
export async function inboundImpactOf(flight: FlightRow, { cached = false } = {}) {
  const report = await getFlightStatus(flight.id);
  if (!inboundMatters(report, Date.now())) return null;
  const inbound = cached ? (cache.get(keyOf(flight, report))?.value ?? null) : await loadInbound(flight, report).catch(() => null);
  return inbound ? { inbound, impact: inboundImpact(inbound.report, report) } : null;
}
