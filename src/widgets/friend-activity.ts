/**
 * Live Activity of a friend's flight (iOS): from an hour before it leaves until it has landed, one
 * at a time. Like the one of the user's own flight, it starts while the app is open and every refresh
 * updates it. It is worked out on this phone, from the flight the friend shares.
 */
import { arrivalInstant, departureInstantOf, formatDuration, localDateString, type FlightStatusReport } from '@planar/shared';
import { Storage } from 'expo-sqlite/kv-store';
import { AppState, Platform } from 'react-native';
import { statusSummary } from '@/components/flight/look';
import { phaseName } from '@/components/flight/moment';
import { flightView } from '@/components/flight/view';
import { clockAt, formatKm } from '@/components/format';
import { displayFlightNumber } from '@/db/airlines';
import { listFlights } from '@/db/flights';
import { friendFlightStatuses, listFriendFlights, listFriends, type FriendFlight } from '@/friends/store';
import i18n, { t } from '@/i18n';
import { lastLivePosition } from '@/providers/live-aircraft';
import { useSettings } from '@/settings/store';
import { statusColor } from '@/theme/brand';
import type { FlightActivityProps } from './flight-activity';

const LEAD_MS = 60 * 60_000;
/** Landed, cancelled, or without news after the expected arrival: it stays this long. */
const KEEP_MS = 15 * 60_000;
/** Flights whose activity was already started: one the user swiped away does not come back. */
const STARTED_KEY = 'planar.friend-activity';
const REMEMBERED = 20;

interface Travelling {
  flight: FriendFlight;
  name: string;
  report: FlightStatusReport | null;
  departsAt: number;
  arrivesAt: number;
  /** Landed or cancelled: the activity says so, then goes. */
  over: boolean;
}

const started = (): string[] => {
  try {
    const ids: unknown = JSON.parse(Storage.getItemSync(STARTED_KEY) ?? '[]');
    return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
};

const sameFlight = (f: { carrier: string | null; number: string | null; departure_date: string }) => (f.carrier && f.number ? `${f.carrier}${f.number} ${f.departure_date}` : null);

async function travelling(now: number): Promise<Travelling[]> {
  const yesterday = localDateString(new Date(now - 86_400_000));
  const [flights, reports, friends, { upcoming }] = await Promise.all([listFriendFlights({ from: yesterday }), friendFlightStatuses(), listFriends(), listFlights(yesterday)]);
  const names = new Map(friends.filter(({ follow }) => follow).map(({ id, name }) => [id, name]));
  // On the same flight, the user's own activity already tells everything.
  const own = new Set(upcoming.map(sameFlight));
  const found: Travelling[] = [];
  for (const flight of flights) {
    const name = names.get(flight.friendId);
    const report = reports[flight.id] ?? null;
    const departsAt = departureInstantOf(flight, report);
    const arrivesAt = arrivalInstant(flight, report);
    if (!name || departsAt === null || arrivesAt === null || now < departsAt - LEAD_MS || now > arrivesAt + KEEP_MS) continue;
    const key = sameFlight(flight);
    if (key && own.has(key)) continue;
    const over = flight.cancelled_at !== null || ['cancelled', 'diverted', 'landed', 'arrived'].includes(report?.status ?? '');
    found.push({ flight, name, report, departsAt, arrivesAt, over });
  }
  return found.sort((a, b) => a.departsAt - b.departsAt);
}

async function propsFor({ flight, name, report, departsAt, arrivesAt, over }: Travelling, now: number): Promise<FlightActivityProps> {
  const { AFTER_DEPARTURE, trackWidth } = await import('./live-activity');
  const number = (await displayFlightNumber({ carrier: flight.carrier, number: flight.number })) ?? `${flight.dep_code}–${flight.arr_code}`;
  const at = (time: number, place: 'dep' | 'arr') =>
    clockAt(time, place === 'dep' ? { lat: flight.dep_lat, lon: flight.dep_lon } : { lat: flight.arr_lat, lon: flight.arr_lon }, i18n.language);
  const view = flightView(flight, report, lastLivePosition(flight.id), now);
  const whose = `${name} · ${number}`;
  const common = {
    number: whose,
    from: flight.dep_code,
    to: flight.arr_code,
    phase: phaseName(view.moment, view.position?.leg ?? null, t),
    progress: view.progress ?? 0,
    trackWidth: trackWidth(),
    // Over, the phase takes the place of the countdown.
    etaAt: over ? 0 : arrivesAt,
    etaLocal: report?.status === 'cancelled' || flight.cancelled_at !== null ? '' : at(arrivesAt, 'arr'),
    untilLabel: t('widgets.friendArrival', { name }),
    etaLabel: t('status.arrival'),
    toGo: view.toGoM !== null ? t('widgets.toGo', { distance: formatKm(view.toGoM, i18n.language) }) : '',
    arrivalInfo: '',
  };
  if (over || now >= departsAt) return { ...common, ...AFTER_DEPARTURE };
  const delay = report?.delayMinutes ?? 0;
  const summary = report ? statusSummary(report, t) : null;
  return {
    ...common,
    before: true,
    departsAt,
    departLocal: at(departsAt, 'dep'),
    beforeLabel: t('widgets.friendDeparture', { name }),
    gateLabel: t('widgets.gate'),
    gate: report?.departure.gate ?? '',
    status: delay >= 1 ? t('flights.delayed', { delay: formatDuration(delay) }) : (summary?.label ?? t('status.values.scheduled')),
    statusColor: statusColor.dark[summary?.tone ?? 'onTime'],
    note: whose,
    noteIcon: 'person.fill',
  };
}

let chain: Promise<void> = Promise.resolve();

/** Start, update or end the activity of the friend who is travelling; never throws. */
export function syncFriendActivity(): Promise<void> {
  if (Platform.OS !== 'ios') return Promise.resolve();
  chain = chain.then(sync).catch((error) => {
    if (__DEV__) console.warn('Friend Live Activity not updated', error);
  });
  return chain;
}

async function sync(): Promise<void> {
  const { FriendFlightActivity: Factory } = await import('./flight-activity');
  const [existing, ...extra] = Factory.getInstances();
  await Promise.all(extra.map((activity) => activity.end('immediate').catch(() => undefined)));
  if (!useSettings.getState().friendActivity) {
    await existing?.end('immediate');
    return;
  }
  const now = Date.now();
  const flights = await travelling(now);
  const known = started();
  if (existing) {
    const shown = flights.find(({ flight }) => flight.id === known.at(-1));
    if (!shown) {
      // No longer shared, or arrived long ago.
      await existing.end('immediate');
    } else if (shown.over) {
      const { after } = await import('expo-widgets');
      await existing.end(after(new Date(now + KEEP_MS)), await propsFor(shown, now));
      // Still on screen: another friend waits until it is gone.
      return;
    } else {
      await existing.update(await propsFor(shown, now), staleAt(shown, now));
      return;
    }
  }
  const next = flights.find(({ flight, over }) => !over && !known.includes(flight.id));
  if (!next || AppState.currentState !== 'active') return;
  Factory.start(await propsFor(next, now), `planar://friends/flight/${encodeURIComponent(next.flight.id)}`, staleAt(next, now));
  Storage.setItemSync(STARTED_KEY, JSON.stringify([...known, next.flight.id].slice(-REMEMBERED)));
}

/** The layout turns to the arrival by itself at the departure, and fades once the arrival has passed without news. */
const staleAt = ({ departsAt, arrivesAt }: Travelling, now: number) => new Date(Math.max(now < departsAt ? departsAt : arrivesAt, now + 1_000));
