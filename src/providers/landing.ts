/**
 * Some providers never say that a flight has landed. Around its arrival, the public trace of its
 * aircraft (adsb.lol) tells when it touched down. Never for FlightAware, whose terms forbid it.
 */
import {
  allowsOtherLiveSources,
  arrivalInstant,
  departureInstantOf,
  fetchAdsbTrace,
  hasLanded,
  touchdownIn,
  withSeenLanding,
  type AircraftPosition,
  type FlightStatusReport,
  type StatusFetch,
} from '@planar/shared';
import type { FlightRow } from '@/db/flights';
import { requestWithTimeout } from '@/network/request';

const MINUTE = 60_000;
/** adsb.lol serves the current day only. */
export const TRACE_MAX_AGE_MS = 20 * 60 * MINUTE;
/** A flight can land before its time. */
const EARLY_MS = 30 * MINUTE;
/** adsb.lol is a free service: the trace of a flight is not read more often. */
const INTERVAL_MS = 5 * MINUTE;

/** The answer of the provider, already paid for, waits for this one: a background refresh only has 30 seconds. */
const LOOKUP_TIMEOUT_MS = 7_000;

const getTrace = (timeoutMs: number): StatusFetch => (url, init) =>
  requestWithTimeout(url, init, timeoutMs, async (response) => {
    const body: unknown = response.ok && response.status !== 204 ? await response.json() : null;
    return { status: response.status, json: async () => body };
  });

export const loadTrace = (icao24: string, timeoutMs = 30_000): Promise<AircraftPosition[]> => fetchAdsbTrace(icao24, getTrace(timeoutMs));

const looked = new Map<string, { at: number; touchdown: number | null }>();

/** The report, closed when its aircraft was seen landing; as it is when nobody saw it. Never throws. */
export async function lookForLanding(flight: FlightRow, report: FlightStatusReport): Promise<FlightStatusReport> {
  const hex = report.aircraft?.icao24;
  if (!hex || hasLanded(report) || report.status === 'cancelled' || report.status === 'diverted' || !allowsOtherLiveSources(report)) return report;
  const now = Date.now();
  const departureAt = departureInstantOf(flight, report);
  const expected = arrivalInstant(flight, report);
  if (departureAt === null || expected === null) return report;
  const planned = Date.parse(report.arrival.gateTime.scheduled ?? '');
  const earliest = Math.min(expected, Number.isFinite(planned) ? planned : expected) - EARLY_MS;
  if (now < earliest || now - expected > TRACE_MAX_AGE_MS) return report;

  const key = `${flight.id} ${hex}`;
  const last = looked.get(key);
  let touchdown = last?.touchdown ?? null;
  if (touchdown === null && now - (last?.at ?? 0) >= INTERVAL_MS) {
    looked.set(key, { at: now, touchdown });
    const ends = { departure: { lat: flight.dep_lat, lon: flight.dep_lon }, arrival: { lat: flight.arr_lat, lon: flight.arr_lon }, departureAt };
    touchdown = await loadTrace(hex, LOOKUP_TIMEOUT_MS).then((positions) => touchdownIn(positions, ends, now)).catch(() => null);
    looked.set(key, { at: now, touchdown });
  }
  return touchdown === null ? report : withSeenLanding(report, touchdown, 'adsb.lol');
}
