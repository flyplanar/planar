import { fetchTrackedAircraft, type IncomingAircraft, type TrackedAircraftQuery } from '@planar/shared';
import { requestWithTimeout } from '@/network/request';

const ADSB_CACHE_MS = 90_000;
/** A flight uses at most a registration and a few callsign aliases; keep the cache small. */
const ADSB_CACHE_MAX_ENTRIES = 16;
const TIMEOUT_MS = 15_000;
const aircraftCache = new Map<string, { expiresAt: number; value: IncomingAircraft | null }>();
const aircraftRequests = new Map<string, Promise<IncomingAircraft | null>>();

/** Forget transient ADS-B positions and aliases after deleting flight data. */
export function clearIncomingAircraftMemoryCache(): void {
  aircraftCache.clear();
  aircraftRequests.clear();
}

const get = async (url: string, init: { headers: Record<string, string> }) => {
  return requestWithTimeout(url, init, TIMEOUT_MS, async (response) => {
    const body: unknown = response.status === 204 || response.status === 404 || response.status === 429
      ? null
      : await response.json();
    return { status: response.status, json: async () => body };
  });
};

/** Drop expired responses so no ADS-B position outlives the 90-second reuse window in this cache. */
function pruneAircraftCache(now: number) {
  for (const [key, entry] of aircraftCache) {
    if (entry.expiresAt <= now) aircraftCache.delete(key);
  }
  // Map iteration follows insertion order, so the oldest responses go first.
  for (const key of aircraftCache.keys()) {
    if (aircraftCache.size <= ADSB_CACHE_MAX_ENTRIES) break;
    aircraftCache.delete(key);
  }
}

/** ADS-B positions are deliberately transient and are never written to the flight database. */
export function loadTrackedAircraft(query: TrackedAircraftQuery) {
  const registration = query.registration?.trim().toUpperCase() || null;
  const callsign = query.callsign?.trim().toUpperCase() || null;
  const key = registration ? `reg:${registration}` : callsign ? `callsign:${callsign}` : null;
  if (!key) return Promise.resolve(null);
  pruneAircraftCache(Date.now());
  const cached = aircraftCache.get(key);
  if (cached) return Promise.resolve(cached.value);
  const existing = aircraftRequests.get(key);
  if (existing) return existing;
  const request = fetchTrackedAircraft({ registration, callsign }, get).then((value) => {
    aircraftCache.delete(key);
    aircraftCache.set(key, { value, expiresAt: Date.now() + ADSB_CACHE_MS });
    pruneAircraftCache(Date.now());
    return value;
  }).finally(() => aircraftRequests.delete(key));
  aircraftRequests.set(key, request);
  return request;
}

/** Compatibility helper for the pre-flight aircraft card. */
export function loadIncomingAircraft(registration: string) {
  return loadTrackedAircraft({ registration });
}
