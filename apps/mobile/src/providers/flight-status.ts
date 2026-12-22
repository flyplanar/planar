/**
 * Today's status of a flight from the user's own key (BYOK): AeroDataBox, FlightAware AeroAPI or
 * AirLabs. Each key is kept in the OS keychain / keystore (not in the settings file) and only sent
 * to its provider (for AeroDataBox, to the gateway the user chose: RapidAPI, API.Market or
 * AeroDataBox itself).
 */
import {
  fetchFlightStatus,
  localDateString,
  ProviderError,
  type AeroDataBoxGateway,
  type FlightStatusReport,
  type StatusProviderId,
  STATUS_PROVIDERS,
} from '@planar/shared';
import * as SecureStore from 'expo-secure-store';
import type { FlightRow } from '@/db/flights';
import { saveFlightStatus } from '@/db/flight-status';
import { getPlanarInstanceCredentials } from './instance';
import { useSettings } from '@/settings/store';
import { syncNextFlightWidget } from '@/widgets/sync';
import { requestWithTimeout } from '@/network/request';

/** One secure-store entry per provider, so switching provider keeps the other keys. */
const keyName = (provider: StatusProviderId) => `planar.${provider}.key`;
const current = () => useSettings.getState().statusProvider;
const TIMEOUT_MS = 20_000;
/** Automatic refreshes per flight: at most one attempt this often, longer after a quota error. */
export const AUTO_REFRESH_MS = 15 * 60_000;
const QUOTA_BACKOFF_MS = 60 * 60_000;

export const getStatusKey = (provider: StatusProviderId = current()) => SecureStore.getItemAsync(keyName(provider));
export const setStatusKey = (key: string, provider: StatusProviderId = current()) => SecureStore.setItemAsync(keyName(provider), key.trim());
export const clearStatusKey = (provider: StatusProviderId = current()) => SecureStore.deleteItemAsync(keyName(provider));

/** The provider's key was removed: when it was the one in use, switch to another that still has a key. */
export async function leaveStatusProvider(removed: StatusProviderId): Promise<void> {
  if (current() !== removed) return;
  for (const provider of STATUS_PROVIDERS) {
    if (provider !== removed && (await getStatusKey(provider).catch(() => null))) {
      useSettings.getState().setStatusProvider(provider);
      return;
    }
  }
}

export class NoKeyError extends Error {
  override name = 'NoKeyError';
}

/** GET with a timeout that also covers reading the body; an error body is kept when it is JSON. */
const get = async (url: string, init: { headers: Record<string, string> }) => {
  // A redirect would carry the key to another host.
  return requestWithTimeout(url, { headers: init.headers, redirect: 'error' }, TIMEOUT_MS, async (res) => {
    const body: unknown = res.status === 204 ? null : res.ok ? await res.json() : await res.json().catch(() => null);
    return { status: res.status, json: async () => body };
  });
};

/** Last automatic attempt per flight, successful or not, and when the next one is allowed. */
const nextAutoAttempt = new Map<string, number>();

/** Forget per-flight refresh timing after the local flight list is cleared. */
export function clearFlightStatusMemoryCache(): void {
  nextAutoAttempt.clear();
}

/** Whether an automatic refresh may run now for this flight (on-demand refreshes always may). */
export function mayAutoRefresh(flightId: string, storedFetchedAt: number | null): boolean {
  const now = Date.now();
  if (storedFetchedAt !== null && now - storedFetchedAt < AUTO_REFRESH_MS) return false;
  return now >= (nextAutoAttempt.get(flightId) ?? 0);
}

/** Fetch and store the status of a flight; null when the provider does not know it that day. */
export async function refreshFlightStatus(flight: FlightRow): Promise<FlightStatusReport | null> {
  if (!flight.carrier || !flight.number) throw new ProviderError('format', 'flight without a flight number');
  const { statusProvider: provider, statusGateway: gateway } = useSettings.getState();
  return refreshFromProvider(flight, provider, gateway);
}

/** Refreshes a watched flight through its configured instance after a push notification. */
export function refreshInstanceFlightStatus(flight: FlightRow): Promise<FlightStatusReport | null> {
  return refreshFromProvider(flight, 'instance', useSettings.getState().statusGateway);
}

async function refreshFromProvider(flight: FlightRow, provider: StatusProviderId, gateway: AeroDataBoxGateway): Promise<FlightStatusReport | null> {
  const report = await askProvider(flight, provider, gateway);
  if (report) {
    await saveFlightStatus(flight.id, report);
    void syncNextFlightWidget();
  }
  return report;
}

/** Status of a flight that is not the user's own: asked in the same way, but not stored with their flights. */
export function fetchStatusOf(flight: FlightRow): Promise<FlightStatusReport | null> {
  const { statusProvider: provider, statusGateway: gateway } = useSettings.getState();
  return askProvider(flight, provider, gateway);
}

async function askProvider(flight: FlightRow, provider: StatusProviderId, gateway: AeroDataBoxGateway): Promise<FlightStatusReport | null> {
  if (!flight.carrier || !flight.number) throw new ProviderError('format', 'flight without a flight number');
  const [key, instance] = await Promise.all([
    getStatusKey(provider),
    provider === 'instance' ? getPlanarInstanceCredentials() : Promise.resolve(null),
  ]);
  if (!key || (provider === 'instance' && !instance)) throw new NoKeyError(`no ${provider} key`);
  nextAutoAttempt.set(flight.id, Date.now() + AUTO_REFRESH_MS);
  try {
    return await fetchFlightStatus(
      provider,
      {
        gateway,
        key,
        flightNumber: `${flight.carrier}${flight.number}`,
        date: flight.departure_date,
        from: flight.dep_code,
        to: flight.arr_code,
        instanceUrl: instance?.url,
      },
      get,
    );
  } catch (e) {
    if (e instanceof ProviderError && e.kind === 'quota') nextAutoAttempt.set(flight.id, Date.now() + QUOTA_BACKOFF_MS);
    throw e;
  }
}

/** Check a key against a well-known flight number on today's date (any answer but auth is fine). */
export async function testStatusKey(key: string, provider: Exclude<StatusProviderId, 'instance'>, gateway: AeroDataBoxGateway): Promise<'ok' | 'auth' | 'quota' | 'error'> {
  try {
    await fetchFlightStatus(provider, { gateway, key, flightNumber: 'AF6', date: localDateString(new Date()) }, get);
    return 'ok';
  } catch (e) {
    if (e instanceof ProviderError && (e.kind === 'auth' || e.kind === 'quota')) return e.kind;
    return 'error';
  }
}
