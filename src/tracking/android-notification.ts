/** Android-only live tracking summary. Expo Notifications exposes sticky notifications but no Android Live Update/progress style. */
import { estimateArrival, routeProgress } from '@planar/flight-engine';
import type { TrackPoint } from '@planar/shared';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications/build/NotificationChannelManager.types';
import { AppState, Platform } from 'react-native';
import { formatKm } from '@/components/format';
import { getFlight, type FlightRow } from '@/db/flights';
import { displayFlightNumber } from '@/db/airlines';
import i18n, { t } from '@/i18n';

const CHANNEL = 'flight-progress';
const UPDATE_INTERVAL_MS = 15_000;
const TYPE = 'planar-flight-progress';

let lastId: string | null = null;
let lastUpdateAt = 0;
let lastPhase: string | null = null;
let permission: boolean | null = null;
let channelReady = false;
const flights = new Map<string, FlightRow>();

AppState.addEventListener('change', (state) => {
  if (state === 'active') permission = null;
});

async function prepare(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  if (permission === null) permission = (await Notifications.getPermissionsAsync()).granted;
  if (!permission) return false;
  if (!channelReady) {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: t('inflight.trackingNotificationChannel'),
      importance: AndroidImportance.LOW,
      sound: null,
      vibrationPattern: [],
    });
    channelReady = true;
  }
  if (lastUpdateAt === 0) {
    const presented = await Notifications.getPresentedNotificationsAsync().catch(() => []);
    for (const notification of presented) {
      if (notification.request.content.data?.kind === TYPE) {
        await Notifications.dismissNotificationAsync(notification.request.identifier).catch(() => undefined);
      }
    }
  }
  return true;
}

async function flightFor(id: string | null): Promise<FlightRow | null> {
  if (!id) return null;
  const cached = flights.get(id);
  if (cached) return cached;
  const flight = await getFlight(id);
  if (flight) flights.set(id, flight);
  return flight;
}

async function notificationText(point: TrackPoint, flight: FlightRow | null) {
  const phase = t(`inflight.phases.${point.phase}`);
  if (!flight) return { title: t('inflight.notificationTitle'), body: t('inflight.trackingNotificationWaiting', { phase }) };
  const number = (await displayFlightNumber({ carrier: flight.carrier, number: flight.number })) ?? `${flight.dep_code} → ${flight.arr_code}`;
  const progress = routeProgress(
    { lat: flight.dep_lat, lon: flight.dep_lon },
    { lat: flight.arr_lat, lon: flight.arr_lon },
    { lat: point.lat, lon: point.lon },
  );
  const etaAt = estimateArrival(point.t, progress.toGoM, point.groundSpeedMps);
  const eta = etaAt ? new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit' }).format(etaAt) : null;
  const remaining = formatKm(progress.toGoM, i18n.language);
  return {
    title: t('inflight.trackingNotificationTitle', { number, route: `${flight.dep_code} → ${flight.arr_code}` }),
    body: eta
      ? t('inflight.trackingNotificationBody', { phase, remaining, eta })
      : t('inflight.trackingNotificationBodyNoEta', { phase, remaining }),
  };
}

/** Publishes a quiet, sticky update; it is rate-limited and replaced on the next accepted fix. */
export async function publishAndroidTrackingNotification(point: TrackPoint, flightId: string | null): Promise<void> {
  if (!(await prepare())) return;
  const now = Date.now();
  if (point.phase === lastPhase && now - lastUpdateAt < UPDATE_INTERVAL_MS) return;
  const text = await notificationText(point, await flightFor(flightId));
  const nextId = await Notifications.scheduleNotificationAsync({
    content: {
      title: text.title,
      body: text.body,
      sticky: true,
      autoDismiss: false,
      priority: Notifications.AndroidNotificationPriority.LOW,
      data: { kind: TYPE, url: '/inflight' },
    },
    trigger: { channelId: CHANNEL },
  });
  const oldId = lastId;
  lastId = nextId;
  lastUpdateAt = now;
  lastPhase = point.phase;
  if (oldId && oldId !== nextId) await Notifications.dismissNotificationAsync(oldId).catch(() => undefined);
}

export async function clearAndroidTrackingNotification(): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (lastId) await Notifications.dismissNotificationAsync(lastId).catch(() => undefined);
  const presented = await Notifications.getPresentedNotificationsAsync().catch(() => []);
  await Promise.all(presented
    .filter((notification) => notification.request.content.data?.kind === TYPE)
    .map((notification) => Notifications.dismissNotificationAsync(notification.request.identifier).catch(() => undefined)));
  lastId = null;
  lastUpdateAt = 0;
  lastPhase = null;
  permission = null;
  flights.clear();
}
