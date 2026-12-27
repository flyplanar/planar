/** Tells the user once about each friend they will cross. The relay and the instance know nothing about it. */
import * as Notifications from 'expo-notifications';
import { Storage } from 'expo-sqlite/kv-store';
import { Platform } from 'react-native';
import { upcomingEncounters, type FriendEncounter } from '@/friends/encounters';
import { t } from '@/i18n';
import { useSettings } from '@/settings/store';
import { FLIGHT_CHANNEL, ensureFlightChannel } from './reminders';

export const TOLD_ENCOUNTERS_KEY = 'encounters.told';

/** One per friend and flight, whatever the airport: a delay does not make it news again. Being on the same flight is. */
const keyOf = ({ flight, friendFlightId, kind }: FriendEncounter) => `${flight.id}|${friendFlightId}|${kind}`;

export function encounterText({ kind, timed, friendName: name, airportCode: airport }: FriendEncounter): string {
  if (kind === 'flight') return t('encounters.flight', { name });
  return t(timed ? 'encounters.airport' : 'encounters.day', { name, airport });
}

let chain: Promise<void> = Promise.resolve();

/** Never throws, one run at a time. */
export function tellEncounters(): Promise<void> {
  chain = chain.then(tell).catch((error) => {
    if (__DEV__) console.warn('tellEncounters failed', error);
  });
  return chain;
}

async function tell(): Promise<void> {
  if (!useSettings.getState().notifyEncounters || !(await Notifications.getPermissionsAsync()).granted) return;
  const encounters = await upcomingEncounters();
  const stored = await Storage.getItem(TOLD_ENCOUNTERS_KEY);
  const told = new Set<string>(stored ? (JSON.parse(stored) as string[]) : []);
  const news = encounters.filter((encounter) => !told.has(keyOf(encounter)));
  // Only what is still ahead is remembered.
  const next = JSON.stringify(encounters.map(keyOf));
  if (next !== (stored ?? '[]')) await Storage.setItem(TOLD_ENCOUNTERS_KEY, next);
  if (!news.length) return;
  await ensureFlightChannel();
  for (const encounter of news) {
    const { flight } = encounter;
    await Notifications.scheduleNotificationAsync({
      identifier: `encounter-${keyOf(encounter)}`,
      content: { title: encounterText(encounter), body: `${flight.dep_code} → ${flight.arr_code}`, data: { url: `/flight/${flight.id}` } },
      trigger: Platform.OS === 'android' ? { channelId: FLIGHT_CHANNEL } : null,
    });
  }
}
