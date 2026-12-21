import { filterStateAfter, initialFilter, initialPhaseState, phaseStateAfter } from '@planar/flight-engine';
import * as Crypto from 'expo-crypto';
import * as Location from 'expo-location';
import { closeStaleTracks, createTrack, deleteTrack, endTrack, findOpenTrack, loadPoints } from '@/db/tracks';
import { t } from '@/i18n';
import { acquireBarometer } from './barometer';
import { flushRecorder } from './recorder';
import { stopSimulation } from './simulator';
import { MAX_POINTS_IN_MEMORY, useTracking } from './store';
import { drainLocations, LOCATION_TASK, markTrackingStopped } from './task';

let releaseBarometer: (() => void) | null = null;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function dropBarometer(): void {
  releaseBarometer?.();
  releaseBarometer = null;
}

/**
 * Start recording. Must be called from a user action with the app in the foreground:
 * iOS keeps "When In Use" updates alive in the background only if they start in the
 * foreground, and Android forbids starting a location foreground service from the background.
 * Never rejects: failures end up in the store's `error`.
 */
export async function startTracking(flightId: string | null = null): Promise<void> {
  const { status } = useTracking.getState();
  if (status === 'tracking' || status === 'starting') return;
  useTracking.setState({ status: 'starting', error: null });
  let createdId: string | null = null;
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') {
      useTracking.setState({ status: 'error', error: t('inflight.permissionDenied') });
      return;
    }
    await closeStaleTracks(null);
    createdId = Crypto.randomUUID();
    await createTrack(createdId, Date.now(), flightId);
    useTracking.setState({
      trackId: createdId,
      mode: 'gnss',
      flightId,
      points: [],
      last: null,
      rejected: 0,
      filter: initialFilter(),
      phaseState: initialPhaseState(),
    });
    releaseBarometer ??= await acquireBarometer();
    await Location.startLocationUpdatesAsync(LOCATION_TASK, {
      accuracy: Location.Accuracy.BestForNavigation,
      activityType: Location.ActivityType.Airborne,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      distanceInterval: 0,
      timeInterval: 1000,
      foregroundService: {
        notificationTitle: t('inflight.notificationTitle'),
        notificationBody: t('inflight.notificationBody'),
        killServiceOnDestroy: false,
      },
    });
    useTracking.setState({ status: 'tracking' });
  } catch (e) {
    dropBarometer();
    if (createdId) await deleteTrack(createdId).catch(() => undefined);
    useTracking.setState({ status: 'error', error: message(e), trackId: null, mode: null });
  }
}

/**
 * Stop recording. The track is closed only once the OS has actually stopped the updates; on
 * failure the track stays open and the user can retry. Never rejects.
 */
export async function stopTracking(): Promise<void> {
  const { trackId, mode } = useTracking.getState();
  if (mode === 'simulation') return stopSimulation();
  try {
    if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) {
      await Location.stopLocationUpdatesAsync(LOCATION_TASK);
    }
  } catch (e) {
    useTracking.setState({ error: message(e) });
    return;
  }
  dropBarometer();
  markTrackingStopped();
  // Let the batches already received be written to this track before it is closed.
  await drainLocations();
  useTracking.setState({
    status: 'idle',
    mode: null,
    trackId: null,
    flightId: null,
    filter: initialFilter(),
    phaseState: initialPhaseState(),
  });
  await flushRecorder();
  if (trackId) await endTrack(trackId, Date.now()).catch((e: unknown) => useTracking.setState({ error: message(e) }));
}

/** On launch: reattach to a track still running (app reopened mid-flight), close the others. */
export async function restoreTracking(): Promise<void> {
  try {
    const running = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false);
    const open = running ? await findOpenTrack() : null;
    if (running && open) {
      const points = await loadPoints(open.id);
      const last = points[points.length - 1] ?? null;
      useTracking.setState({
        status: 'tracking',
        mode: 'gnss',
        flightId: open.flight_id,
        trackId: open.id,
        points: points.slice(-MAX_POINTS_IN_MEMORY),
        last,
        filter: filterStateAfter(points),
        phaseState: phaseStateAfter(points),
      });
      releaseBarometer ??= await acquireBarometer();
    } else if (running) {
      // Updates survived but their track is gone: nothing to record into.
      await Location.stopLocationUpdatesAsync(LOCATION_TASK).catch(() => undefined);
    }
    // Tracks left open by a killed app or a reboot end at their last recorded point.
    await closeStaleTracks(open?.id ?? null);
  } catch (e) {
    useTracking.setState({ error: message(e) });
  }
}
