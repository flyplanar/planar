import { fetchIncomingAircraft, type IncomingAircraft } from '@planar/shared';

const ADSB_CACHE_MS = 90_000;
const aircraftCache = new Map<string, { expiresAt: number; value: IncomingAircraft | null }>();
const aircraftRequests = new Map<string, Promise<IncomingAircraft | null>>();

const get = async (url: string, init: { headers: Record<string, string> }) => {
  const response = await fetch(url, init);
  return { status: response.status, json: () => response.json() as Promise<unknown> };
};

/** ADS-B positions are deliberately transient and are never written to the flight database. */
export function loadIncomingAircraft(registration: string) {
  const key = registration.trim().toUpperCase();
  const cached = aircraftCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.value);
  const existing = aircraftRequests.get(key);
  if (existing) return existing;
  const request = fetchIncomingAircraft(key, get).then((value) => {
    aircraftCache.set(key, { value, expiresAt: Date.now() + ADSB_CACHE_MS });
    return value;
  }).finally(() => aircraftRequests.delete(key));
  aircraftRequests.set(key, request);
  return request;
}
