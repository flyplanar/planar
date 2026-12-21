import { fetchAirportWeather, fetchIncomingAircraft } from '@planar/shared';
import type { IncomingAircraft } from '@planar/shared';

const WEATHER_CACHE_MS = 10 * 60_000;
const ADSB_CACHE_MS = 90_000;
const weatherCache = new Map<string, { expiresAt: number; value: Awaited<ReturnType<typeof fetchAirportWeather>> }>();
const aircraftCache = new Map<string, { expiresAt: number; value: IncomingAircraft | null }>();
const weatherRequests = new Map<string, Promise<Awaited<ReturnType<typeof fetchAirportWeather>>>>();
const aircraftRequests = new Map<string, Promise<IncomingAircraft | null>>();

const get = async (url: string, init: { headers: Record<string, string> }) => {
  const response = await fetch(url, init);
  return { status: response.status, json: () => response.json() as Promise<unknown> };
};

/** Short process-local cache follows AviationWeather's update cadence and avoids repeat reads. */
export function loadAirportWeather(airports: readonly string[]) {
  const key = [...new Set(airports.map((code) => code.trim().toUpperCase()))].sort().join(',');
  const cached = weatherCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.value);
  const existing = weatherRequests.get(key);
  if (existing) return existing;
  const request = fetchAirportWeather(airports, get).then((value) => {
    weatherCache.set(key, { value, expiresAt: Date.now() + WEATHER_CACHE_MS });
    return value;
  }).finally(() => weatherRequests.delete(key));
  weatherRequests.set(key, request);
  return request;
}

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
