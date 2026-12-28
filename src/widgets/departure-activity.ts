/**
 * Live Activity of the next flight in the hours before it leaves (iOS): countdown, gate, delay and
 * the aircraft on its way. The system only lets it start while the app is open; afterwards every
 * refresh, background ones included, updates it. Tracking the flight takes the same activity over.
 */
import { formatDuration, arrivalInstant, departureInstantOf, inboundArrival, type FlightStatusReport } from '@planar/shared';
import * as Location from 'expo-location';
import { Storage } from 'expo-sqlite/kv-store';
import { AppState, Platform } from 'react-native';
import { statusSummary } from '@/components/flight/look';
import { clockAt } from '@/components/format';
import { displayFlightNumber } from '@/db/airlines';
import { loadCities, shortCity } from '@/db/cities';
import { getFlightStatus } from '@/db/flight-status';
import { listFlights, type FlightRow } from '@/db/flights';
import i18n, { t } from '@/i18n';
import { inboundImpactOf } from '@/providers/inbound';
import { statusColor } from '@/theme/brand';
import { LOCATION_TASK } from '@/tracking/sampling';
import { useTracking } from '@/tracking/store';
import type { FlightActivityProps } from './flight-activity';

/** The system ends an activity after 8 hours: this leaves the longest delays and a flight behind it. */
const LEAD_MS = 5 * 3_600_000;
/** Without tracking, the activity then counts down to the arrival, and stays this long after it. */
const AFTER_ARRIVAL_MS = 15 * 60_000;
const KEEP_CANCELLED_MS = 60 * 60_000;
/** Flight whose activity was already started: one the user swiped away does not come back. */
const STARTED_KEY = 'planar.departure-activity';

interface Leaving {
  flight: FlightRow;
  report: FlightStatusReport | null;
  departsAt: number;
  arrivesAt: number;
}

const isTracking = () => {
  const { status } = useTracking.getState();
  return status === 'tracking' || status === 'starting';
};

/** The flight leaving soon, or already gone and not landed yet. A cancelled one only counts if its activity is on screen. */
async function leavingFlight(now: number, shown: string | null): Promise<Leaving | null> {
  const from = new Date(now - 86_400_000);
  const day = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-${String(from.getDate()).padStart(2, '0')}`;
  const { upcoming } = await listFlights(day);
  const found: Leaving[] = [];
  for (const flight of upcoming.slice(0, 8)) {
    if (flight.cancelled_at !== null && flight.id !== shown) continue;
    const report = await getFlightStatus(flight.id);
    const departsAt = departureInstantOf(flight, report);
    const arrivesAt = arrivalInstant(flight, report);
    if (departsAt === null || arrivesAt === null || now < departsAt - LEAD_MS || now > arrivesAt + AFTER_ARRIVAL_MS) continue;
    if (report?.status === 'landed' || report?.status === 'arrived') continue;
    found.push({ flight, report, departsAt, arrivesAt });
  }
  return found.sort((a, b) => a.departsAt - b.departsAt)[0] ?? null;
}

/** `cached`: without waiting for a request about the aircraft. */
async function propsFor({ flight, report, departsAt, arrivesAt }: Leaving, cached: boolean): Promise<FlightActivityProps> {
  const { trackWidth } = await import('./live-activity');
  const [number, cities, inbound] = await Promise.all([
    displayFlightNumber({ carrier: flight.carrier, number: flight.number }),
    loadCities([flight]),
    inboundImpactOf(flight, { cached }).catch(() => null),
  ]);
  const at = (time: number, place: 'dep' | 'arr') =>
    clockAt(time, place === 'dep' ? { lat: flight.dep_lat, lon: flight.dep_lon } : { lat: flight.arr_lat, lon: flight.arr_lon }, i18n.language);
  const summary = report ? statusSummary(report, t) : null;
  const delay = report?.delayMinutes ?? 0;
  const city = cities[flight.arr_ident];
  const { terminal, gate } = report?.departure ?? {};
  const incoming = inbound ? inboundArrival(inbound.inbound.report) : null;
  const waitingForAircraft = incoming !== null && incoming > Date.now();
  const departLocal = at(departsAt, 'dep');
  const cancelled = flight.cancelled_at !== null;
  return {
    number: number ?? `${flight.dep_code}–${flight.arr_code}`,
    from: flight.dep_code,
    to: flight.arr_code,
    phase: cancelled ? t('status.values.cancelled') : t('widgets.plannedDeparture', { time: departLocal }),
    progress: 0,
    trackWidth: trackWidth(),
    etaAt: cancelled ? 0 : arrivesAt,
    etaLocal: at(arrivesAt, 'arr'),
    untilLabel: t('widgets.untilCity', { city: city ? shortCity(city) : flight.arr_code }),
    etaLabel: t('status.arrival'),
    toGo: '',
    arrivalInfo: '',
    before: true,
    departsAt,
    departLocal,
    beforeLabel: t('widgets.beforeDeparture'),
    gateLabel: t('widgets.gate'),
    gate: gate ?? '',
    status: cancelled ? t('status.values.cancelled') : delay >= 1 ? t('flights.delayed', { delay: formatDuration(delay) }) : (summary?.label ?? t('status.values.scheduled')),
    statusColor: statusColor.dark[cancelled ? 'cancelled' : (summary?.tone ?? 'onTime')],
    note: waitingForAircraft
      ? t('widgets.aircraftLands', { time: at(incoming, 'dep') })
      : [terminal ? t('widgets.terminal', { v: terminal }) : null, flight.seat ? t('widgets.seat', { v: flight.seat }) : null].filter(Boolean).join(' · '),
    noteIcon: waitingForAircraft ? 'airplane.arrival' : 'figure.walk',
  };
}

let chain: Promise<void> = Promise.resolve();

/** Start, update or end the activity of the flight about to leave; never throws. */
export function syncDepartureActivity(): Promise<void> {
  if (Platform.OS !== 'ios') return Promise.resolve();
  chain = chain.then(sync).catch((error) => {
    if (__DEV__) console.warn('Departure Live Activity not updated', error);
  });
  return chain;
}

async function sync(): Promise<void> {
  if (isTracking()) return;
  // Woken in the background, the app may not have restored a recording in progress yet: its activity stays.
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false)) return;
  const now = Date.now();
  const { default: Factory } = await import('./flight-activity');
  const [first, ...extra] = Factory.getInstances();
  let existing: typeof first | undefined = first;
  const started = Storage.getItemSync(STARTED_KEY);
  const leaving = await leavingFlight(now, existing ? started : null);
  await Promise.all(extra.map((activity) => activity.end('immediate').catch(() => undefined)));
  if (isTracking()) return;
  const mayStart = !!leaving && AppState.currentState === 'active' && started !== leaving.flight.id && now < leaving.departsAt;
  // One left by another flight would open that flight when tapped.
  if (existing && (!leaving || started !== leaving.flight.id)) {
    await existing.end('immediate');
    existing = undefined;
  }
  if (!leaving || (!existing && !mayStart)) return;
  const { flight, departsAt } = leaving;
  const props = await propsFor(leaving, !existing);
  // Tracking takes the activity over as soon as it starts.
  if (isTracking()) return;
  // Once the departure has passed, the layout switches to the arrival on its own.
  const stale = new Date(Math.max(departsAt, now + 1_000));
  if (existing) {
    if (flight.cancelled_at !== null) {
      const { after } = await import('expo-widgets');
      await existing.end(after(new Date(now + KEEP_CANCELLED_MS)), props);
      return;
    }
    await existing.update(props, stale);
    return;
  }
  Factory.start(props, `planar://flight/${flight.id}`, stale);
  Storage.setItemSync(STARTED_KEY, flight.id);
  // Now on screen: complete it with the aircraft on its way.
  await sync();
}
