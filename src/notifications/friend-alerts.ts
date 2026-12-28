/**
 * A friend's landing, told from this phone alone: a notification is planned for the expected arrival,
 * moved whenever a newer time is known, and replaced by the real landing when the app sees it.
 * The relay and the instance know nothing about it.
 */
import { arrivalInstant, FLIGHT_OVER_AFTER_MS, localDateString } from '@planar/shared';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { friendFlightStatuses, listFriendFlights, listFriends } from '@/friends/store';
import { t } from '@/i18n';
import { useSettings } from '@/settings/store';
import { FLIGHT_CHANNEL, ensureFlightChannel } from './reminders';

const PREFIX = 'friend-';
/** With the reminders of the user's own flights, this stays under the 64 iOS keeps. */
const MAX_PLANNED = 12;

let chain: Promise<void> = Promise.resolve();

/** Plan the landings again from what is known now. Never throws, one run at a time. */
export function syncFriendAlerts(): Promise<void> {
  chain = chain.then(plan).catch((error) => {
    if (__DEV__) console.warn('syncFriendAlerts failed', error);
  });
  return chain;
}

async function plan(): Promise<void> {
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    pending.filter((n) => n.identifier.startsWith(PREFIX)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  if (!useSettings.getState().notifyFriends) return;
  const now = Date.now();
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const [flights, reports, friends] = await Promise.all([listFriendFlights({ from: localDateString(yesterday) }), friendFlightStatuses(), listFriends()]);
  if (!flights.length) return;
  await ensureFlightChannel();
  const names = new Map(friends.map(({ id, name }) => [id, name]));
  let planned = 0;
  for (const flight of flights) {
    if (planned >= MAX_PLANNED) return;
    const report = reports[flight.id] ?? null;
    if (report && ['cancelled', 'diverted', 'landed', 'arrived'].includes(report.status)) continue;
    const at = arrivalInstant(flight, report);
    if (at === null || at <= now + 60_000) continue;
    planned++;
    await Notifications.scheduleNotificationAsync({
      identifier: `${PREFIX}${flight.id}`,
      content: {
        title: t('friendAlerts.dueTitle', { name: names.get(flight.friendId) ?? '' }),
        body: t('friendAlerts.dueBody', { route: `${flight.dep_code} → ${flight.arr_code}` }),
        data: { url: `/friends/flight/${flight.id}` },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at), channelId: FLIGHT_CHANNEL },
    });
  }
}

/** A refresh has just seen this friend's flight land. Takes the place of the planned notification. */
export async function tellFriendLanded(flightId: string): Promise<void> {
  if (!useSettings.getState().notifyFriends || !(await Notifications.getPermissionsAsync()).granted) return;
  const [flights, reports, friends] = await Promise.all([listFriendFlights(), friendFlightStatuses(), listFriends()]);
  const flight = flights.find(({ id }) => id === flightId);
  if (!flight) return;
  const at = arrivalInstant(flight, reports[flightId] ?? null);
  if (at !== null && Date.now() - at > FLIGHT_OVER_AFTER_MS) return; // Old news.
  await ensureFlightChannel();
  await Notifications.scheduleNotificationAsync({
    identifier: `landed-${flight.id}`,
    content: {
      title: t('friendAlerts.landedTitle', { name: friends.find(({ id }) => id === flight.friendId)?.name ?? '' }),
      body: `${flight.dep_code} → ${flight.arr_code}`,
      data: { url: `/friends/flight/${flight.id}` },
    },
    trigger: Platform.OS === 'android' ? { channelId: FLIGHT_CHANNEL } : null,
  });
  await Notifications.dismissNotificationAsync(`${PREFIX}${flight.id}`).catch(() => undefined);
}
