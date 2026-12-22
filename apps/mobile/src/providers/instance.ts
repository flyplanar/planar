import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications/build/NotificationChannelManager.types';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { normalisePlanarInstanceUrl } from '@planar/shared';
import type { FlightRow } from '@/db/flights';
import { requestWithTimeout } from '@/network/request';

const URL_KEY = 'planar.instance.url';
const TOKEN_KEY = 'planar.instance.key';
const WATCH_PREFIX = 'planar.instance.watch.';
const TIMEOUT_MS = 15_000;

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
  await SecureStore.setItemAsync(URL_KEY, baseUrl);
  await SecureStore.setItemAsync(TOKEN_KEY, token.trim());
}

export async function clearPlanarInstanceCredentials(): Promise<void> {
  await Promise.all([SecureStore.deleteItemAsync(URL_KEY), SecureStore.deleteItemAsync(TOKEN_KEY)]);
}

/** Probes public health first, then proves that the bearer token can call the authenticated API. */
export async function testPlanarInstance(url: string, token: string): Promise<'ok' | 'auth' | 'error'> {
  let baseUrl: string;
  try {
    baseUrl = normalisePlanarInstanceUrl(url);
  } catch {
    return 'error';
  }
  try {
    const health = await request(`${baseUrl}/health`);
    if (!health.ok) return 'error';
    const status = await request(`${baseUrl}/v1/flights/AF6/${new Date().toISOString().slice(0, 10)}?from=CDG&to=JFK`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token.trim()}` },
    });
    if (status.status === 401) return 'auth';
    return 'ok';
  } catch {
    return 'error';
  }
}

/** Adds one watch if notifications are allowed and the server is configured. */
export async function watchFlightOnInstance(flight: FlightRow, locale: 'en' | 'fr'): Promise<'saved' | 'not-configured' | 'permission-denied'> {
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
      if (!response.ok) throw new Error(`Instance watch request failed (${response.status})`);
      return response.json() as Promise<unknown>;
    },
  );
  if (!body || typeof body !== 'object' || typeof (body as { id?: unknown }).id !== 'string') throw new Error('Instance returned an invalid watch response');
  await SecureStore.setItemAsync(`${WATCH_PREFIX}${flight.id}`, JSON.stringify({ id: (body as { id: string }).id, url: credentials.url }));
  return 'saved';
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

