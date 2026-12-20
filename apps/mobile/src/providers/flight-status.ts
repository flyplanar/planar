/**
 * Today's status of a flight from the user's own AeroDataBox key (BYOK). The key is kept in the
 * OS keychain / keystore (not in the settings file) and only sent to the gateway the user chose
 * (RapidAPI, API.Market or AeroDataBox itself).
 */
import { fetchAeroDataBoxStatus, localDateString, ProviderError, type AeroDataBoxGateway, type FlightStatusReport } from '@planar/shared';
import * as SecureStore from 'expo-secure-store';
import type { FlightRow } from '@/db/flights';
import { saveFlightStatus } from '@/db/flight-status';
import { useSettings } from '@/settings/store';
import { syncNextFlightWidget } from '@/widgets/sync';

const KEY_NAME = 'planar.aerodatabox.key';
const TIMEOUT_MS = 20_000;
/** Automatic refreshes per flight: at most one attempt this often, longer after a quota error. */
export const AUTO_REFRESH_MS = 15 * 60_000;
const QUOTA_BACKOFF_MS = 60 * 60_000;

export const getStatusKey = () => SecureStore.getItemAsync(KEY_NAME);
export const setStatusKey = (key: string) => SecureStore.setItemAsync(KEY_NAME, key.trim());
export const clearStatusKey = () => SecureStore.deleteItemAsync(KEY_NAME);

export class NoKeyError extends Error {
  override name = 'NoKeyError';
}

/** GET with a timeout that also covers reading the body; the body is parsed for 2xx only. */
const get = async (url: string, init: { headers: Record<string, string> }) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: init.headers, signal: controller.signal });
    const body: unknown = res.ok && res.status !== 204 ? await res.json() : null;
    return { status: res.status, json: async () => body };
  } finally {
    clearTimeout(timer);
  }
};

/** Last automatic attempt per flight, successful or not, and when the next one is allowed. */
const nextAutoAttempt = new Map<string, number>();

/** Whether an automatic refresh may run now for this flight (on-demand refreshes always may). */
export function mayAutoRefresh(flightId: string, storedFetchedAt: number | null): boolean {
  const now = Date.now();
  if (storedFetchedAt !== null && now - storedFetchedAt < AUTO_REFRESH_MS) return false;
  return now >= (nextAutoAttempt.get(flightId) ?? 0);
}

/** Fetch and store the status of a flight; null when the provider does not know it that day. */
export async function refreshFlightStatus(flight: FlightRow): Promise<FlightStatusReport | null> {
  if (!flight.carrier || !flight.number) throw new ProviderError('format', 'flight without a flight number');
  const key = await getStatusKey();
  if (!key) throw new NoKeyError('no AeroDataBox key');
  nextAutoAttempt.set(flight.id, Date.now() + AUTO_REFRESH_MS);
  try {
    const report = await fetchAeroDataBoxStatus(
      {
        gateway: useSettings.getState().statusGateway,
        key,
        flightNumber: `${flight.carrier}${flight.number}`,
        date: flight.departure_date,
        from: flight.dep_code,
        to: flight.arr_code,
      },
      get,
    );
    if (report) {
      await saveFlightStatus(flight.id, report);
      void syncNextFlightWidget();
    }
    return report;
  } catch (e) {
    if (e instanceof ProviderError && e.kind === 'quota') nextAutoAttempt.set(flight.id, Date.now() + QUOTA_BACKOFF_MS);
    throw e;
  }
}

/** Check a key against a well-known flight number on today's date (any answer but auth is fine). */
export async function testStatusKey(key: string, gateway: AeroDataBoxGateway): Promise<'ok' | 'auth' | 'quota' | 'error'> {
  try {
    await fetchAeroDataBoxStatus({ gateway, key, flightNumber: 'AF6', date: localDateString(new Date()) }, get);
    return 'ok';
  } catch (e) {
    if (e instanceof ProviderError && (e.kind === 'auth' || e.kind === 'quota')) return e.kind;
    return 'error';
  }
}
