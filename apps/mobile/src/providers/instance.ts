import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications/build/NotificationChannelManager.types';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { normalisePlanarInstanceUrl } from '@planar/shared';
import { getAppDb } from '@/db/app-db';
import type { FlightRow } from '@/db/flights';
import { requestWithTimeout } from '@/network/request';
import { acquireAppOperationLock } from '@/tracking/reset-guard';
import { INSTANCE_REDIRECT_URI } from './instance-auth';

const URL_KEY = 'planar.instance.url';
const TOKEN_KEY = 'planar.instance.key';
const WATCH_PREFIX = 'planar.instance.watch.';
const WATCH_RETRY_MS = 15 * 60_000;
const TIMEOUT_MS = 15_000;

export interface InstanceInfo {
  name: string;
  version: string;
  api: number;
  setupRequired: boolean;
  features: { status: boolean; watches: boolean; backup: boolean };
}

export interface InstanceProfile {
  device: { id: string; name: string };
  user: { id: string; name: string; email: string };
}

export interface InstanceAuthTokens extends InstanceProfile {
  token: string;
}

export class InstanceRequestError extends Error {
  override name = 'InstanceRequestError';

  constructor(readonly status: number | null, readonly reason: 'network' | 'not-found' | 'setup-required' | 'invalid-url' | 'invalid-response' | 'http') {
    super(reason);
  }
}

export interface PlanarInstanceCredentials {
  url: string;
  token: string;
}

export async function getPlanarInstanceCredentials(): Promise<PlanarInstanceCredentials | null> {
  const [url, token] = await Promise.all([SecureStore.getItemAsync(URL_KEY), SecureStore.getItemAsync(TOKEN_KEY)]);
  if (!url || !token) return null;
  try {
    return { url: normalisePlanarInstanceUrl(url), token };
  } catch {
    return null;
  }
}

export async function savePlanarInstanceCredentials(url: string, token: string): Promise<void> {
  const baseUrl = normalisePlanarInstanceUrl(url);
  if (!token.trim()) throw new Error('Instance token is required');
  const releaseOperation = await acquireAppOperationLock();
  try {
    await clearCredentials();
    await clearLocalWatchMetadata().catch(() => undefined);
    await SecureStore.setItemAsync(TOKEN_KEY, token.trim());
    await SecureStore.setItemAsync(URL_KEY, baseUrl);
  } catch (error) {
    await clearCredentials().catch(() => undefined);
    throw error;
  } finally {
    releaseOperation();
  }
}

export async function clearPlanarInstanceCredentials(): Promise<void> {
  const releaseOperation = await acquireAppOperationLock();
  try {
    await clearCredentials();
  } finally {
    releaseOperation();
  }
}

async function clearCredentials(): Promise<void> {
  await Promise.all([SecureStore.deleteItemAsync(URL_KEY), SecureStore.deleteItemAsync(TOKEN_KEY)]);
}

async function clearLocalWatchMetadata(): Promise<void> {
  const db = await getAppDb();
  const flights = await db.getAllAsync<{ id: string }>('SELECT id FROM flights');
  await Promise.all(flights.map(({ id }) => SecureStore.deleteItemAsync(`${WATCH_PREFIX}${id}`)));
}

export async function discoverPlanarInstance(url: string): Promise<{ url: string; info: InstanceInfo }> {
  let baseUrl: string;
  try {
    baseUrl = normalisePlanarInstanceUrl(url);
  } catch {
    throw new InstanceRequestError(null, 'invalid-url');
  }
  const response = await request(`${baseUrl}/v1/instance`).catch(() => {
    throw new InstanceRequestError(null, 'network');
  });
  if (response.status === 404) throw new InstanceRequestError(404, 'not-found');
  if (!response.ok) throw new InstanceRequestError(response.status, 'http');
  let value: unknown;
  try {
    value = await response.json();
  } catch {
    throw new InstanceRequestError(response.status, 'invalid-response');
  }
  if (!isInstanceInfo(value)) throw new InstanceRequestError(response.status, 'invalid-response');
  if (value.setupRequired) throw new InstanceRequestError(response.status, 'setup-required');
  return { url: baseUrl, info: value };
}

export async function exchangePlanarAuthCode(url: string, code: string, verifier: string): Promise<InstanceAuthTokens> {
  const baseUrl = normalisePlanarInstanceUrl(url);
  let response: Response;
  try {
    response = await request(`${baseUrl}/v1/auth/token`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, code_verifier: verifier, redirect_uri: INSTANCE_REDIRECT_URI }),
    });
  } catch {
    throw new InstanceRequestError(null, 'network');
  }
  if (!response.ok) throw new InstanceRequestError(response.status, 'http');
  let value: unknown;
  try {
    value = await response.json();
  } catch {
    throw new InstanceRequestError(response.status, 'invalid-response');
  }
  if (!isAuthTokens(value)) throw new InstanceRequestError(response.status, 'invalid-response');
  return value;
}

export async function getPlanarInstanceProfile(credentials: PlanarInstanceCredentials): Promise<InstanceProfile> {
  const response = await request(`${credentials.url}/v1/me`, {
    headers: { Accept: 'application/json', Authorization: `Bearer ${credentials.token}` },
  }).catch(() => {
    throw new InstanceRequestError(null, 'network');
  });
  if (response.status === 401) throw new InstanceRequestError(401, 'http');
  if (!response.ok) throw new InstanceRequestError(response.status, 'http');
  let value: unknown;
  try {
    value = await response.json();
  } catch {
    throw new InstanceRequestError(response.status, 'invalid-response');
  }
  if (!isInstanceProfile(value)) throw new InstanceRequestError(response.status, 'invalid-response');
  return value;
}

export async function revokeAndClearPlanarInstance(): Promise<'revoked' | 'offline'> {
  const releaseOperation = await acquireAppOperationLock();
  try {
    const credentials = await getPlanarInstanceCredentials();
    let revoked = false;
    if (credentials) {
      try {
        const response = await request(`${credentials.url}/v1/me/device`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${credentials.token}` },
        });
        revoked = response.status === 204 || response.status === 401;
      } catch {
        revoked = false;
      }
    }
    await clearCredentials();
    return revoked ? 'revoked' : 'offline';
  } finally {
    releaseOperation();
  }
}

/** Probes public health first, then proves that the bearer token can call the authenticated API. */
export async function testPlanarInstance(url: string, token: string): Promise<'ok' | 'auth' | 'provider-not-configured' | 'provider-unavailable' | 'error'> {
  let baseUrl: string;
  try {
    baseUrl = normalisePlanarInstanceUrl(url);
  } catch {
    return 'error';
  }
  try {
    const info = await discoverPlanarInstance(baseUrl);
    if (!info.info.features.status) return 'provider-not-configured';
    const status = await request(`${baseUrl}/v1/flights/AF6/${new Date().toISOString().slice(0, 10)}?from=CDG&to=JFK`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token.trim()}` },
    });
    if (status.status === 401) return 'auth';
    if (status.status === 503) return 'provider-not-configured';
    if (status.status === 404 || (status.status >= 200 && status.status < 300)) return 'ok';
    return 'provider-unavailable';
  } catch {
    return 'error';
  }
}

/** Adds one watch if notifications are allowed and the server is configured. */
export async function watchFlightOnInstance(flight: FlightRow, locale: 'en' | 'fr'): Promise<'saved' | 'not-configured' | 'not-known-yet' | 'permission-denied'> {
  const credentials = await getPlanarInstanceCredentials();
  if (!credentials || !flight.carrier || !flight.number) return 'not-configured';
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('flight-updates', {
      name: 'Flight updates',
      importance: AndroidImportance.DEFAULT,
    });
  }
  let permission = await Notifications.getPermissionsAsync();
  if (permission.status !== 'granted') permission = await Notifications.requestPermissionsAsync();
  if (permission.status !== 'granted') return 'permission-denied';
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) throw new Error('Expo project ID is missing from the app configuration');
  const expoPushToken = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  const body = await requestWithTimeout(
    `${credentials.url}/v1/watches`,
    {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${credentials.token}` },
      body: JSON.stringify({
        number: `${flight.carrier}${flight.number}`,
        date: flight.departure_date,
        from: flight.dep_code,
        to: flight.arr_code,
        expoPushToken,
        locale,
      }),
    },
    TIMEOUT_MS,
    async (response) => {
      if (response.status === 404) return null;
      if (response.status === 401) throw new InstanceRequestError(401, 'http');
      if (!response.ok) throw new InstanceRequestError(response.status, 'http');
      return response.json() as Promise<unknown>;
    },
  );
  if (body === null) {
    await rememberUnknownWatch(flight.id, credentials.url);
    return 'not-known-yet';
  }
  if (!body || typeof body !== 'object' || typeof (body as { id?: unknown }).id !== 'string' || !(body as { id: string }).id.trim()) {
    throw new InstanceRequestError(null, 'invalid-response');
  }
  await SecureStore.setItemAsync(`${WATCH_PREFIX}${flight.id}`, JSON.stringify({ id: (body as { id: string }).id, url: credentials.url }));
  return 'saved';
}

/** Creates an upcoming watch only when permission has already been granted. */
export async function ensureFlightWatchOnInstance(
  flight: FlightRow,
  locale: 'en' | 'fr',
): Promise<'saved' | 'not-configured' | 'permission-denied' | 'already-saved' | 'not-known-yet'> {
  if (!flight.carrier || !flight.number) return 'not-configured';
  const credentials = await getPlanarInstanceCredentials();
  if (!credentials) return 'not-configured';
  const key = `${WATCH_PREFIX}${flight.id}`;
  const old = await SecureStore.getItemAsync(key);
  if (old) {
    try {
      const saved = JSON.parse(old) as { id?: unknown; url?: unknown; retryAt?: unknown };
      if (typeof saved.url === 'string' && normalisePlanarInstanceUrl(saved.url) === credentials.url) {
        if (typeof saved.id === 'string' && saved.id.trim()) return 'already-saved';
        if (typeof saved.retryAt === 'number' && saved.retryAt > Date.now()) return 'not-known-yet';
      }
    } catch {
      // Replace stale or malformed local watch metadata with the configured instance's watch.
    }
    await SecureStore.deleteItemAsync(key);
  }
  let permission = await Notifications.getPermissionsAsync();
  if (permission.status !== 'granted') return 'permission-denied';
  return createFlightWatch(credentials, flight, locale);
}

async function createFlightWatch(
  credentials: PlanarInstanceCredentials,
  flight: FlightRow,
  locale: 'en' | 'fr',
): Promise<'saved' | 'not-known-yet'> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('flight-updates', {
      name: 'Flight updates',
      importance: AndroidImportance.DEFAULT,
    });
  }
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) throw new Error('Expo project ID is missing from the app configuration');
  const expoPushToken = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  const body = await requestWithTimeout(
    `${credentials.url}/v1/watches`,
    {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${credentials.token}` },
      body: JSON.stringify({
        number: `${flight.carrier}${flight.number}`,
        date: flight.departure_date,
        from: flight.dep_code,
        to: flight.arr_code,
        expoPushToken,
        locale,
      }),
    },
    TIMEOUT_MS,
    async (response) => {
      if (response.status === 404) return null;
      if (response.status === 401) throw new InstanceRequestError(401, 'http');
      if (!response.ok) throw new InstanceRequestError(response.status, 'http');
      return response.json() as Promise<unknown>;
    },
  );
  if (body === null) {
    await rememberUnknownWatch(flight.id, credentials.url);
    return 'not-known-yet';
  }
  if (!body || typeof body !== 'object' || typeof (body as { id?: unknown }).id !== 'string' || !(body as { id: string }).id.trim()) {
    throw new InstanceRequestError(null, 'invalid-response');
  }
  await SecureStore.setItemAsync(`${WATCH_PREFIX}${flight.id}`, JSON.stringify({ id: (body as { id: string }).id, url: credentials.url }));
  return 'saved';
}

async function rememberUnknownWatch(flightId: string, url: string): Promise<void> {
  await SecureStore.setItemAsync(
    `${WATCH_PREFIX}${flightId}`,
    JSON.stringify({ url, retryAt: Date.now() + WATCH_RETRY_MS }),
  );
}

/** Stops the server watch when the user removes its flight from the app. */
export async function stopFlightWatch(flightId: string): Promise<void> {
  await requestFlightWatchRemoval(flightId);
}

/** Ask the saved instance to remove one watch, throwing when it cannot be contacted. */
export async function requestFlightWatchRemoval(flightId: string): Promise<'none' | 'removed'> {
  const key = `${WATCH_PREFIX}${flightId}`;
  const raw = await SecureStore.getItemAsync(key);
  if (!raw) return 'none';
  const credentials = await getPlanarInstanceCredentials();
  if (!credentials) throw new Error('Instance credentials are missing');
  let stored: { id?: unknown; url?: unknown };
  try {
    stored = JSON.parse(raw) as { id?: unknown; url?: unknown };
  } catch {
    await SecureStore.deleteItemAsync(key);
    return 'none';
  }
  if (typeof stored.id !== 'string' || typeof stored.url !== 'string') {
    await SecureStore.deleteItemAsync(key);
    return 'none';
  }
  if (normalisePlanarInstanceUrl(stored.url) !== credentials.url) {
    throw new Error('The saved watch belongs to another instance');
  }
  const response = await request(`${credentials.url}/v1/watches/${encodeURIComponent(stored.id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${credentials.token}` },
  });
  if (!response.ok && response.status !== 404) throw new Error(`Instance watch removal failed (${response.status})`);
  await SecureStore.deleteItemAsync(key);
  return 'removed';
}

export function forgetFlightWatch(flightId: string): Promise<void> {
  return SecureStore.deleteItemAsync(`${WATCH_PREFIX}${flightId}`);
}

async function request(url: string, init: RequestInit = {}): Promise<Response> {
  return requestWithTimeout(url, init, TIMEOUT_MS, async (response) => response);
}

function isInstanceInfo(value: unknown): value is InstanceInfo {
  if (!value || typeof value !== 'object') return false;
  const info = value as Partial<InstanceInfo>;
  const features = info.features as Partial<InstanceInfo['features']> | undefined;
  return typeof info.name === 'string' && typeof info.version === 'string' && typeof info.api === 'number' &&
    typeof info.setupRequired === 'boolean' && !!features && typeof features.status === 'boolean' &&
    typeof features.watches === 'boolean' && typeof features.backup === 'boolean';
}

function isInstanceProfile(value: unknown): value is InstanceProfile {
  if (!value || typeof value !== 'object') return false;
  const profile = value as Partial<InstanceProfile>;
  return isNamedRecord(profile.device) && isNamedRecord(profile.user) && typeof profile.user.email === 'string';
}

function isAuthTokens(value: unknown): value is InstanceAuthTokens {
  if (!value || typeof value !== 'object') return false;
  const tokens = value as Partial<InstanceAuthTokens>;
  return typeof tokens.token === 'string' && !!tokens.token && isInstanceProfile({ device: tokens.device, user: tokens.user });
}

function isNamedRecord(value: unknown): value is { id: string; name: string } {
  if (!value || typeof value !== 'object') return false;
  const record = value as { id?: unknown; name?: unknown };
  return typeof record.id === 'string' && typeof record.name === 'string';
}

