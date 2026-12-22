/**
 * Background location task. Imported from the app entry point (index.ts), before expo-router:
 * route modules load lazily and never in a headless relaunch, so defining the task in a layout
 * would leave the OS's queued locations with no handler.
 */
import { annotatePhases, filterFixes, filterStateAfter, phaseStateAfter, toTrackPoint, type RawLocation } from '@planar/flight-engine';
import type { LocationObject } from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { appendPoints, findOpenTrack, loadPoints } from '@/db/tracks';
import { sampleBattery } from './battery';
import { recordLocations } from './recorder';
import { acquireBarometer } from './barometer';
import { publishAndroidTrackingNotification } from './android-notification';
import { LOCATION_TASK, updateSampling } from './sampling';
import { pushPoints, useTracking } from './store';

export { LOCATION_TASK };

/** CLError.locationUnknown */
const NO_FIX_YET = /kCLErrorDomain Code=0\b/;
/** Pressure readings older than this are not attached to a fix. */
const PRESSURE_MAX_AGE_MS = 10_000;

/**
 * Set once this process has stopped a recording: from then on a batch arriving without a track
 * in memory is a straggler of that recording, not a headless relaunch to recover.
 */
let stoppedHere = false;
let recoveredBarometerRelease: (() => void) | null = null;
export const markTrackingStopped = () => {
  stoppedHere = true;
  recoveredBarometerRelease?.();
  recoveredBarometerRelease = null;
};

async function recoverOpenTrack(): Promise<string | null> {
  // Headless relaunch: memory is empty, recover the open track and its state from the database.
  const open = await findOpenTrack();
  if (!open) return null;
  const points = await loadPoints(open.id);
  const last = points[points.length - 1] ?? null;
  useTracking.setState({
    trackId: open.id,
    status: 'tracking',
    mode: 'gnss',
    flightId: open.flight_id,
    last,
    filter: filterStateAfter(points),
    phaseState: phaseStateAfter(points),
  });
  recoveredBarometerRelease ??= await acquireBarometer();
  return open.id;
}

async function processBatch(locations: readonly RawLocation[], simulated: boolean, trackIdAtCall: string | null): Promise<void> {
  // A simulated batch belongs to the simulation that produced it, never to a recovered track.
  const trackId = trackIdAtCall ?? useTracking.getState().trackId ?? (simulated || stoppedHere ? null : await recoverOpenTrack());
  if (!trackId || (simulated && useTracking.getState().trackId !== trackId)) return;
  const state = useTracking.getState();
  if (!simulated) recordLocations(trackId, locations);
  // The real barometer says nothing about a simulated flight.
  const pressure =
    !simulated && state.pressureHpa !== null && state.pressureAt !== null && Date.now() - state.pressureAt < PRESSURE_MAX_AGE_MS
      ? state.pressureHpa
      : null;

  const fixes = [...locations]
    .sort((a, b) => a.timestamp - b.timestamp)
    .map((loc) => {
      const point = toTrackPoint(loc, pressure);
      return simulated ? { ...point, pressureHpa: loc.pressureHpa ?? null, source: 'simulated' as const } : point;
    });
  const { state: filter, accepted, rejected } = filterFixes(state.filter, fixes);
  const { state: phaseState, points } = annotatePhases(state.phaseState, accepted);
  // Positions are arriving: an earlier location error no longer applies.
  useTracking.setState((s) => ({ filter, phaseState, rejected: s.rejected + rejected, ...(simulated ? {} : { error: null }) }));
  pushPoints(points);
  await appendPoints(trackId, points);
  if (!simulated) {
    await sampleBattery(trackId).catch(() => undefined);
    void updateSampling(points);
    const last = points.at(-1);
    if (last) await publishAndroidTrackingNotification(last, state.flightId).catch(() => undefined);
  }
}

/**
 * Batches are handled one at a time: the task can fire again before the previous batch is
 * gated and written, and both would otherwise read the same gate state.
 */
let queue: Promise<void> = Promise.resolve();
export function handleLocations(locations: readonly RawLocation[], options: { simulated?: boolean } = {}): Promise<void> {
  const trackId = useTracking.getState().trackId;
  const run = queue.then(() => processBatch(locations, options.simulated ?? false, trackId));
  queue = run.catch(() => undefined);
  return run;
}

TaskManager.defineTask<{ locations: LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    // iOS reports "location unknown" while it searches for a first fix, then keeps trying.
    if (!NO_FIX_YET.test(error.message)) useTracking.setState({ error: error.message });
    return;
  }
  if (data?.locations?.length) {
    try {
      await handleLocations(data.locations);
    } catch (e) {
      useTracking.setState({ error: e instanceof Error ? e.message : String(e) });
    }
  }
});

/** Resolves once every batch received so far has been written. */
export const drainLocations = (): Promise<void> => queue;
