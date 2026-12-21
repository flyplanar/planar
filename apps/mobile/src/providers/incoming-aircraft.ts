import { fetchTrackedAircraft, type IncomingAircraft, type TrackedAircraftQuery } from '@planar/shared';
import { requestWithTimeout } from '@/network/request';

const ADSB_CACHE_MS = 90_000;
const TIMEOUT_MS = 15_000;
const aircraftCache = new Map<string, { expiresAt: number; value: IncomingAircraft | null }>();
const aircraftRequests = new Map<string, Promise<IncomingAircraft | null>>();

const get = async (url: string, init: { headers: Record<string, string> }) => {
  return requestWithTimeout(url, init, TIMEOUT_MS, async (response) => {
    const body: unknown = response.status === 204 || response.status === 404 || response.status === 429
      ? null
      : await response.json();
    return { status: response.status, json: async () => body };
  });
};

/** ADS-B positions are deliberately transient and are never written to the flight database. */
export function loadTrackedAircraft(query: TrackedAircraftQuery) {
  const registration = query.registration?.trim().toUpperCase() || null;
  const callsign = query.callsign?.trim().toUpperCase() || null;
  const key = registration ? `reg:${registration}` : callsign ? `callsign:${callsign}` : null;
  if (!key) return Promise.resolve(null);
  const cached = aircraftCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.value);
  const existing = aircraftRequests.get(key);
  if (existing) return existing;
  const request = fetchTrackedAircraft({ registration, callsign }, get).then((value) => {
    aircraftCache.set(key, { value, expiresAt: Date.now() + ADSB_CACHE_MS });
    return value;
  }).finally(() => aircraftRequests.delete(key));
  aircraftRequests.set(key, request);
  return request;
}

/** Compatibility helper for the pre-flight aircraft card. */
export function loadIncomingAircraft(registration: string) {
  return loadTrackedAircraft({ registration });
}
