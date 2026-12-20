/**
 * Today's status of a flight from the user's own AeroDataBox key (BYOK). The key never leaves
 * the device except in the request to the chosen gateway, and is kept in the OS keychain /
 * keystore, not in the settings file.
 */
import { fetchAeroDataBoxStatus, localDateString, ProviderError, type AeroDataBoxGateway, type FlightStatusReport } from '@planar/shared';
import * as SecureStore from 'expo-secure-store';
import type { FlightRow } from '@/db/flights';
import { saveFlightStatus } from '@/db/flight-status';
import { useSettings } from '@/settings/store';

const KEY_NAME = 'planar.aerodatabox.key';

export const getStatusKey = () => SecureStore.getItemAsync(KEY_NAME);
export const setStatusKey = (key: string) => SecureStore.setItemAsync(KEY_NAME, key.trim());
export const clearStatusKey = () => SecureStore.deleteItemAsync(KEY_NAME);

export class NoKeyError extends Error {
  override name = 'NoKeyError';
}

const get = async (url: string, init: { headers: Record<string, string> }) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(url, { headers: init.headers, signal: controller.signal });
    return { status: res.status, json: () => res.json() as Promise<unknown> };
  } finally {
    clearTimeout(timer);
  }
};

/** Fetch and store the status of a flight; null when the provider does not know it that day. */
export async function refreshFlightStatus(flight: FlightRow): Promise<FlightStatusReport | null> {
  if (!flight.carrier || !flight.number) throw new ProviderError('format', 'flight without a flight number');
  const key = await getStatusKey();
  if (!key) throw new NoKeyError('no AeroDataBox key');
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
  if (report) await saveFlightStatus(flight.id, report);
  return report;
}

/** Check a key against a well-known flight number on today's date (any answer but auth is fine). */
export async function testStatusKey(key: string, gateway: AeroDataBoxGateway): Promise<'ok' | 'auth' | 'quota' | 'error'> {
  try {
    await fetchAeroDataBoxStatus(
      { gateway, key, flightNumber: 'AF6', date: localDateString(new Date()) },
      get,
    );
    return 'ok';
  } catch (e) {
    if (e instanceof ProviderError && (e.kind === 'auth' || e.kind === 'quota')) return e.kind;
    return 'error';
  }
}
