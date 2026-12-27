/**
 * Local reminders for upcoming flights (J4, first step): the evening before (prepare the offline
 * maps while on Wi-Fi) and the morning of the flight, at fixed local hours; earlier for a flight
 * that leaves early. Everything is scheduled on the device: no push server.
 */
import { formatDuration, leavePlan, localDateString } from '@planar/shared';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications/build/NotificationChannelManager.types';
import { Platform } from 'react-native';
import { listFlights, type FlightRow } from '@/db/flights';
import { displayFlightNumber } from '@/db/airlines';
import type { FlightChange } from '@/flights/changes';
import i18n, { t } from '@/i18n';
import { flightPackStatus } from '@/packs/manager';
import { useSettings } from '@/settings/store';
import { clockAt } from '@/components/format';
import { getFlightStatus } from '@/db/flight-status';
import { syncNextFlightWidget } from '@/widgets/sync';

const PREFIX = 'flight-';
export const FLIGHT_CHANNEL = 'flights';
const EVE_HOUR = 19;
const DAY_HOUR = 7;
/** The morning reminder comes at least this long before the departure. */
const DAY_LEAD_MS = 2 * 3_600_000;
/** iOS keeps at most 64 pending local notifications per app. */
const MAX_FLIGHTS = 22;
/** The time to leave is recalled this long before, for the next flights only. */
const LEAVE_NOTICE_MS = 15 * 60_000;
const MAX_LEAVES = 6;

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

export async function ensureFlightChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(FLIGHT_CHANNEL, {
    name: t('reminders.channel'),
    importance: AndroidImportance.DEFAULT,
  });
}

/** Ask for permission (call from a user action, e.g. after adding a flight). */
export async function requestReminderPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

function at(date: string, hour: number, dayOffset = 0): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d + dayOffset, hour, 0, 0);
}

const routeLabel = async (f: FlightRow) => {
  const route = `${f.dep_code} → ${f.arr_code}`;
  const flightNumber = await displayFlightNumber({ carrier: f.carrier, number: f.number });
  return flightNumber ? `${flightNumber} · ${route}` : route;
};

async function schedule(id: string, date: Date, title: string, body: string, flightId: string) {
  if (date.getTime() <= Date.now() + 60_000) return;
  await Notifications.scheduleNotificationAsync({
    identifier: id,
    content: { title, body, data: { url: `/flight/${flightId}` } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: FLIGHT_CHANNEL },
  });
}

/** Said at once, also while the app is open. */
export async function notifyCancellation(flight: FlightRow, cancelled: boolean): Promise<void> {
  if (!useSettings.getState().notifyChanges || !(await Notifications.getPermissionsAsync()).granted) return;
  await ensureFlightChannel();
  const route = await routeLabel(flight);
  await Notifications.scheduleNotificationAsync({
    identifier: `cancelled-${flight.id}`,
    content: {
      title: t(cancelled ? 'reminders.cancelledTitle' : 'reminders.restoredTitle', { route }),
      body: t(cancelled ? 'reminders.cancelledBody' : 'reminders.restoredBody'),
      data: { url: `/flight/${flight.id}` },
    },
    trigger: Platform.OS === 'android' ? { channelId: FLIGHT_CHANNEL } : null,
  });
}

const changeText = (change: FlightChange): string => {
  switch (change.kind) {
    case 'gate':
      return t('reminders.gate', { gate: change.value });
    case 'terminal':
      return t('reminders.terminal', { terminal: change.value });
    case 'diverted':
      return t('reminders.diverted');
    default: {
      const text = change.kind === 'delay' ? t('reminders.delay', { delay: formatDuration(change.minutes) }) : t('reminders.onTime');
      if (!change.time) return text;
      return `${text} · ${t(change.end === 'departure' ? 'reminders.departureAt' : 'reminders.arrivalAt', { time: change.time })}`;
    }
  }
};

/** One notification per flight: a newer change takes the place of the previous one. */
export async function notifyChanges(flight: FlightRow, changes: readonly FlightChange[]): Promise<void> {
  if (!useSettings.getState().notifyChanges || !(await Notifications.getPermissionsAsync()).granted) return;
  await ensureFlightChannel();
  await Notifications.scheduleNotificationAsync({
    identifier: `changed-${flight.id}`,
    content: { title: await routeLabel(flight), body: changes.map(changeText).join('\n'), data: { url: `/flight/${flight.id}` } },
    trigger: Platform.OS === 'android' ? { channelId: FLIGHT_CHANNEL } : null,
  });
}

let settling: ReturnType<typeof setTimeout> | null = null;
/** After a setting that is changed tap by tap: once the user is done. */
export function syncRemindersSoon(): void {
  if (settling) clearTimeout(settling);
  settling = setTimeout(() => void syncReminders(), 1_000);
}

let chain: Promise<void> = Promise.resolve();
let resetPauses = 0;

/** Hold off reminder rescheduling until a destructive flight-data operation completes. */
export async function withRemindersPaused<T>(task: () => Promise<T>): Promise<T> {
  resetPauses++;
  const pending = chain;
  await pending.catch(() => undefined);
  try {
    return await task();
  } finally {
    resetPauses--;
  }
}

/**
 * Replace every flight reminder with the current list of upcoming flights. Never throws. Runs
 * one at a time, so an older run cannot reschedule a flight a newer one has removed.
 */
export function syncReminders(): Promise<void> {
  if (resetPauses) return chain;
  // The Next flight widget follows the same flight list.
  chain = chain.then(async () => {
    if (resetPauses) return;
    await doSync();
    if (!resetPauses) await syncNextFlightWidget();
  });
  return chain;
}

async function doSync(): Promise<void> {
  try {
    if (!(await Notifications.getPermissionsAsync()).granted) return;
    await ensureFlightChannel();
    const pending = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      pending.filter((n) => n.identifier.startsWith(PREFIX)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
    );
    const { notifyReminders, travelTimes, airportMargin } = useSettings.getState();
    if (!notifyReminders) return;
    const { upcoming } = await listFlights(localDateString(new Date()));
    let leaves = 0;
    for (const f of upcoming.filter((flight) => flight.cancelled_at === null).slice(0, MAX_FLIGHTS)) {
      const ready = (await flightPackStatus(f.id)).ready;
      const route = await routeLabel(f);
      await schedule(
        `${PREFIX}${f.id}-eve`,
        at(f.departure_date, EVE_HOUR, -1),
        t('reminders.eveTitle', { route }),
        ready ? t('reminders.eveReady') : t('reminders.evePrepare'),
        f.id,
      );
      await schedule(
        `${PREFIX}${f.id}-day`,
        new Date(Math.min(at(f.departure_date, DAY_HOUR).getTime(), (f.departure_at ?? Infinity) - DAY_LEAD_MS)),
        t('reminders.dayTitle', { route }),
        ready ? t('reminders.dayReady') : t('reminders.dayPrepare'),
        f.id,
      );
      const travel = travelTimes[f.dep_ident];
      const plan = travel === undefined || leaves >= MAX_LEAVES ? null : leavePlan(f, await getFlightStatus(f.id), travel, airportMargin);
      if (!plan) continue;
      leaves++;
      const place = { lat: f.dep_lat, lon: f.dep_lon };
      await schedule(
        `${PREFIX}${f.id}-leave`,
        new Date(plan.leaveAt - LEAVE_NOTICE_MS),
        t('reminders.leaveTitle', { time: clockAt(plan.leaveAt, place, i18n.language) }),
        t('reminders.leaveBody', { airport: f.dep_code, time: clockAt(plan.arriveAt, place, i18n.language), route }),
        f.id,
      );
    }
  } catch (e) {
    if (__DEV__) console.warn('syncReminders failed', e);
  }
}
