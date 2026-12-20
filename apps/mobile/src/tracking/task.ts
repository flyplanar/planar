/**
 * Background location task. Must be imported at module level from the root layout so it is
 * defined before the OS delivers queued locations, even when the app is relaunched headless.
 */
import { rejectFix, toTrackPoint } from '@planar/flight-engine';
import type { TrackPoint } from '@planar/shared';
import type { LocationObject } from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { appendPoints, findOpenTrack } from '@/db/tracks';
import { pushPoints, useTracking } from './store';

export const LOCATION_TASK = 'planar-flight-tracking';

/** Pressure readings older than this are not attached to a fix. */
const PRESSURE_MAX_AGE_MS = 10_000;

async function currentTrackId(): Promise<string | null> {
  const id = useTracking.getState().trackId;
  if (id) return id;
  // Headless relaunch: memory is empty, recover the open track from the database.
  const open = await findOpenTrack();
  if (open) useTracking.setState({ trackId: open.id, status: 'tracking' });
  return open?.id ?? null;
}

export async function handleLocations(locations: readonly LocationObject[]): Promise<void> {
  const trackId = await currentTrackId();
  if (!trackId) return;
  const state = useTracking.getState();
  const pressure =
    state.pressureHpa !== null && state.pressureAt !== null && Date.now() - state.pressureAt < PRESSURE_MAX_AGE_MS
      ? state.pressureHpa
      : null;

  let prev: TrackPoint | null = state.last;
  const accepted: TrackPoint[] = [];
  let rejected = 0;
  for (const loc of [...locations].sort((a, b) => a.timestamp - b.timestamp)) {
    const point = toTrackPoint(loc, pressure);
    if (rejectFix(prev, point)) {
      rejected++;
      continue;
    }
    accepted.push(point);
    prev = point;
  }
  if (rejected) useTracking.setState((s) => ({ rejected: s.rejected + rejected }));
  pushPoints(accepted);
  await appendPoints(trackId, accepted);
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
