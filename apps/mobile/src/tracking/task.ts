/**
 * Background location task. Imported from the app entry point (index.ts), before expo-router:
 * route modules load lazily and never in a headless relaunch, so defining the task in a layout
 * would leave the OS's queued locations with no handler.
 */
import { annotatePhases, gateFixes, initialGate, toTrackPoint, type RawLocation } from '@planar/flight-engine';
import type { LocationObject } from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { appendPoints, findOpenTrack, lastPoint } from '@/db/tracks';
import { pushPoints, useTracking } from './store';

export const LOCATION_TASK = 'planar-flight-tracking';

/** Pressure readings older than this are not attached to a fix. */
const PRESSURE_MAX_AGE_MS = 10_000;

async function currentTrackId(): Promise<string | null> {
  const id = useTracking.getState().trackId;
  if (id) return id;
  // Headless relaunch: memory is empty, recover the open track from the database.
  const open = await findOpenTrack();
  if (open) {
    const last = await lastPoint(open.id);
    useTracking.setState({ trackId: open.id, status: 'tracking', last, gate: initialGate(last) });
  }
  return open?.id ?? null;
}

async function processBatch(locations: readonly RawLocation[], simulated: boolean): Promise<void> {
  const trackId = await currentTrackId();
  if (!trackId) return;
  const state = useTracking.getState();
  // The real barometer says nothing about a simulated flight.
  const pressure =
    !simulated && state.pressureHpa !== null && state.pressureAt !== null && Date.now() - state.pressureAt < PRESSURE_MAX_AGE_MS
      ? state.pressureHpa
      : null;

  const fixes = [...locations]
    .sort((a, b) => a.timestamp - b.timestamp)
    .map((loc) => {
      const point = toTrackPoint(loc, pressure);
      return simulated ? { ...point, source: 'simulated' as const } : point;
    });
  const { state: gate, accepted, rejected } = gateFixes(state.gate, fixes);
  const { state: phaseState, points } = annotatePhases(state.phaseState, accepted);
  useTracking.setState((s) => ({ gate, phaseState, rejected: s.rejected + rejected }));
  pushPoints(points);
  await appendPoints(trackId, points);
}

/**
 * Batches are handled one at a time: the task can fire again before the previous batch is
 * gated and written, and both would otherwise read the same gate state.
 */
let queue: Promise<void> = Promise.resolve();
export function handleLocations(locations: readonly RawLocation[], options: { simulated?: boolean } = {}): Promise<void> {
  const run = queue.then(() => processBatch(locations, options.simulated ?? false));
  queue = run.catch(() => undefined);
  return run;
}

TaskManager.defineTask<{ locations: LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    useTracking.setState({ error: error.message });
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
