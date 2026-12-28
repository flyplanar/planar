/**
 * Applies the adaptive sampling profile (J2, @planar/flight-engine sampling.ts) to the running
 * location updates. Calling startLocationUpdatesAsync again on the same task only changes its
 * options. iOS accepts that in the background. Android refuses it there (a foreground-service
 * task cannot be (re)started from the background), so a change made in the background waits
 * until the app is in front again; until then the OS keeps the previous rate.
 */
import { initialSamplingState, SAMPLING, stepSampling, type SamplingProfile, type SamplingState } from '@planar/flight-engine';
import type { TrackPoint } from '@planar/shared';
import * as Location from 'expo-location';
import { AppState, Platform } from 'react-native';
import { t } from '@/i18n';
import { useSettings } from '@/settings/store';
import { useTracking } from './store';

export const LOCATION_TASK = 'planar-flight-tracking';

/** Full options of the location task for a profile (every call must repeat all of them). */
export function locationOptions(profile: SamplingProfile): Location.LocationTaskOptions {
  const s = SAMPLING[profile];
  return {
    accuracy: s.accuracy === 'navigation' ? Location.Accuracy.BestForNavigation : Location.Accuracy.Highest,
    activityType: Location.ActivityType.Airborne,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    distanceInterval: s.distanceIntervalM,
    timeInterval: s.timeIntervalMs,
    foregroundService: {
      notificationTitle: t('inflight.notificationTitle'),
      notificationBody: t('inflight.notificationBody'),
      killServiceOnDestroy: false,
    },
  };
}

let state: SamplingState = initialSamplingState();
/** Profile the OS was last given; null = unknown (headless relaunch), so the next one is applied. */
let applied: SamplingProfile | null = null;
/** True while this process drives a recording. */
let active = false;
/** Set once this process stopped a recording: a late batch must not restart the updates. */
let stopped = false;
let chain: Promise<void> = Promise.resolve();

const wanted = (): SamplingProfile => (useSettings.getState().adaptiveSampling ? state.profile : 'dynamic');

function apply(): Promise<void> {
  chain = chain.then(async () => {
    const profile = wanted();
    if (!active || profile === applied) return;
    const { status, mode } = useTracking.getState();
    if (status !== 'tracking' || mode !== 'gnss') return;
    if (Platform.OS === 'android' && AppState.currentState !== 'active') return; // retried on foreground
    try {
      await Location.startLocationUpdatesAsync(LOCATION_TASK, locationOptions(profile));
      applied = profile;
    } catch {
      // The previous rate keeps running; the next batch or foreground retries.
    }
  });
  return chain;
}

/** A recording just started at full rate (or was found running after a relaunch: unknown rate). */
export function beginSampling(knownProfile: SamplingProfile | null): void {
  state = initialSamplingState();
  applied = knownProfile;
  active = true;
  stopped = false;
}

/** Stop changing the rate, and wait for a change in flight to land before the updates stop. */
export function endSampling(): Promise<void> {
  active = false;
  stopped = true;
  state = initialSamplingState();
  applied = null;
  return chain;
}

/** Feed the accepted fixes of a real (not simulated) batch. */
export function updateSampling(points: readonly TrackPoint[]): Promise<void> {
  if (stopped) return Promise.resolve();
  if (!active) beginSampling(null); // headless relaunch: the batch handler runs first
  state = stepSampling(state, points);
  return apply();
}

// Android catch-up once in front again, and the setting switched on or off mid-flight.
AppState.addEventListener('change', (s) => {
  if (s === 'active') void apply();
});
useSettings.subscribe((s, prev) => {
  if (s.adaptiveSampling !== prev.adaptiveSampling) void apply();
});
