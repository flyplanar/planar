/**
 * Live Activity of the tracked flight (iOS): started when tracking starts on a flight, updated
 * from the position stream (at most every 15 s, or at once on a phase change) and ended when
 * tracking stops. Uses the same route progress and arrival estimate as the In flight screen.
 */
import { estimateArrival, routeProgress } from '@planar/flight-engine';
import { timeZoneAt } from '@planar/stats';
import { AppState, Dimensions, Platform } from 'react-native';
import { formatKm } from '@/components/format';
import { loadCities, shortCity } from '@/db/cities';
import { getFlightStatus } from '@/db/flight-status';
import { getFlight, type FlightRow } from '@/db/flights';
import { displayFlightNumber } from '@/db/airlines';
import i18n, { t } from '@/i18n';
import { useTracking } from '@/tracking/store';
import type { FlightActivityProps } from './flight-activity';
import { syncDepartureActivity } from './departure-activity';
import type { LiveActivity } from 'expo-widgets';

const MIN_UPDATE_MS = 15_000;
/** An activity that reached its destination stays this long on the Lock Screen. */
const KEEP_ARRIVED_MS = 15 * 60_000;
/** The system dims the activity when no update arrived for this long. */
const STALE_AFTER_MS = 10 * 60_000;

let current: { activity: LiveActivity<FlightActivityProps>; flightId: string; flight: FlightRow; lastAt: number; phase: string | null } | null = null;
let starting = false;
let activityGeneration = 0;
/** Flight whose activity could not be started (e.g. app relaunched in the background); retried when the app comes to the foreground. */
let failedFor: string | null = null;

const factory = async () => (await import('./flight-activity')).default;

/** Room the banner takes around the route line: screen margins, padding, airport codes and aircraft. */
const TRACK_MARGINS = 198;
export const trackWidth = () => Math.max(80, Math.min(Dimensions.get('window').width, 440) - TRACK_MARGINS);

/** What only the activity shown before the departure says. */
export const AFTER_DEPARTURE = {
  before: false,
  departsAt: 0,
  departLocal: '',
  beforeLabel: '',
  gateLabel: '',
  gate: '',
  status: '',
  statusColor: '#FFFFFF',
  note: '',
  noteIcon: 'figure.walk',
} as const;

/** "14:05" in a time zone, or in the phone's own. */
const clock = (at: number, timeZone?: string) => new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit', timeZone }).format(at);

/** Arrival in the destination's own time, as the boards show it there. */
function localTime(at: number, flight: FlightRow): string {
  try {
    return clock(at, timeZoneAt({ lat: flight.arr_lat, lon: flight.arr_lon }));
  } catch {
    return clock(at);
  }
}

async function propsFor(flight: FlightRow): Promise<FlightActivityProps> {
  const last = useTracking.getState().last;
  const progress = last
    ? routeProgress({ lat: flight.dep_lat, lon: flight.dep_lon }, { lat: flight.arr_lat, lon: flight.arr_lon }, { lat: last.lat, lon: last.lon })
    : null;
  const eta = progress && last ? estimateArrival(last.t, progress.toGoM, last.groundSpeedMps) : null;
  const [number, report, cities] = await Promise.all([
    displayFlightNumber({ carrier: flight.carrier, number: flight.number }),
    getFlightStatus(flight.id).catch(() => null),
    loadCities([flight]),
  ]);
  const etaLocal = eta ? localTime(eta, flight) : '';
  const sameClock = !eta || etaLocal === clock(eta);
  const city = cities[flight.arr_ident];
  const { terminal, baggageBelt } = report?.arrival ?? {};
  return {
    number: number ?? `${flight.dep_code}–${flight.arr_code}`,
    from: flight.dep_code,
    to: flight.arr_code,
    phase: last ? t(`inflight.phases.${last.phase}`) : t('widgets.waiting'),
    progress: progress?.fraction ?? 0,
    ...AFTER_DEPARTURE,
    trackWidth: trackWidth(),
    etaAt: eta ?? 0,
    etaLocal,
    untilLabel: t('widgets.untilCity', { city: city ? shortCity(city) : flight.arr_code }),
    etaLabel: sameClock ? t('status.arrival') : t('widgets.localArrival'),
    toGo: progress ? t('widgets.toGo', { distance: formatKm(progress.toGoM, i18n.language) }) : '',
    arrivalInfo: [terminal ? t('widgets.terminal', { v: terminal }) : null, baggageBelt ? t('widgets.belt', { v: baggageBelt }) : null]
      .filter(Boolean)
      .join(' · '),
  };
}

const stillTracking = (flightId: string) => {
  const t = useTracking.getState();
  return t.status === 'tracking' && t.flightId === flightId;
};

async function start(flightId: string): Promise<void> {
  if (starting) return;
  starting = true;
  const generation = activityGeneration;
  try {
    const flight = await getFlight(flightId);
    if (!flight || !stillTracking(flightId)) return;
    const Factory = await factory();
    if (!stillTracking(flightId)) return;
    // Adopt an activity left running (app relaunched while tracking) rather than replacing it;
    // end any extra one.
    const [existing, ...extra] = Factory.getInstances();
    await Promise.all(extra.map((a) => a.end('immediate').catch(() => {})));
    if (!stillTracking(flightId)) {
      if (existing) await existing.end('immediate').catch(() => {});
      return;
    }
    const props = await propsFor(flight);
    if (generation !== activityGeneration || !stillTracking(flightId)) {
      if (existing) await existing.end('immediate').catch(() => {});
      return;
    }
    const stale = new Date(Date.now() + STALE_AFTER_MS);
    let activity: LiveActivity<FlightActivityProps>;
    if (existing) {
      activity = existing;
      await activity.update(props, stale).catch(() => {});
    } else {
      activity = Factory.start(props, `planar://inflight`, stale);
    }
    current = { activity, flightId, flight, lastAt: Date.now(), phase: useTracking.getState().last?.phase ?? null };
    failedFor = null;
  } catch (e) {
    // Typically ActivityKit refusing a start from the background: wait for the foreground.
    failedFor = flightId;
    if (__DEV__) console.warn('Live Activity not started', e);
  } finally {
    starting = false;
  }
  // Tracking may have stopped while starting.
  if (current && !stillTracking(current.flightId)) void end();
}

async function end(): Promise<void> {
  const c = current;
  current = null;
  if (!c) return;
  try {
    const props = await propsFor(c.flight);
    // Left to the system, an ended activity can stay for hours in front of the next flight's.
    const { after } = await import('expo-widgets');
    const arrived = props.progress > 0.95;
    await c.activity.end(arrived ? after(new Date(Date.now() + KEEP_ARRIVED_MS)) : 'immediate', props);
  } catch (e) {
    if (__DEV__) console.warn('Live Activity not ended', e);
  }
}

function update(force: boolean): void {
  const c = current;
  if (!c) return;
  const phase = useTracking.getState().last?.phase ?? null;
  const now = Date.now();
  if (!force && phase === c.phase && now - c.lastAt < MIN_UPDATE_MS) return;
  c.lastAt = now;
  c.phase = phase;
  void propsFor(c.flight)
    .then((props) => c.activity.update(props, new Date(now + STALE_AFTER_MS)))
    .catch((e) => {
      if (__DEV__) console.warn('Live Activity not updated', e);
    });
}

/**
 * Follow the tracking store once `restored` (the tracking state recovered at launch) settles;
 * returns the unsubscribe function. iOS only.
 */
export function watchFlightActivity(restored: Promise<unknown>): () => void {
  if (Platform.OS !== 'ios') return () => {};
  let stopped = false;
  const sync = () => {
    if (stopped) return;
    const { status, flightId } = useTracking.getState();
    const active = status === 'tracking' && !!flightId;
    if (active && current?.flightId !== flightId) {
      if (current) void end();
      if (failedFor !== flightId) void start(flightId!);
    } else if (!active && current) {
      void end();
    } else {
      update(false);
    }
  };
  let unsubscribe: () => void = () => {};
  void restored
    .catch(() => {})
    .then(() => {
      if (stopped) return;
      // Ends the activities left over from a run that is no longer tracking, but the one of a flight about to leave.
      // Not awaited: it may ask a provider, and tracking started meanwhile must be seen.
      if (useTracking.getState().status !== 'tracking') void syncDepartureActivity();
      sync();
      unsubscribe = useTracking.subscribe((s, prev) => {
        if (s.status !== prev.status || s.flightId !== prev.flightId) {
          failedFor = null;
          sync();
        } else if (s.last !== prev.last) sync();
      });
    });
  const appState = AppState.addEventListener('change', (state) => {
    if (state !== 'active') return;
    failedFor = null;
    sync();
  });
  return () => {
    stopped = true;
    unsubscribe();
    appState.remove();
  };
}

/** End every remaining activity, including one left by a previous process instance. */
export async function endAllFlightActivities(): Promise<void> {
  activityGeneration++;
  current = null;
  failedFor = null;
  if (Platform.OS !== 'ios') return;
  const { default: Own, FriendFlightActivity } = await import('./flight-activity');
  await Promise.all([...Own.getInstances(), ...FriendFlightActivity.getInstances()].map((activity) => activity.end('immediate')));
}
