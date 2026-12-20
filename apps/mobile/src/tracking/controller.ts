import * as Crypto from 'expo-crypto';
import * as Location from 'expo-location';
import { t } from '@/i18n';
import { createTrack, endTrack, findOpenTrack, loadPoints } from '@/db/tracks';
import { acquireBarometer } from './barometer';
import { useTracking } from './store';
import { LOCATION_TASK } from './task';

let releaseBarometer: (() => void) | null = null;

/**
 * Start recording. Must be called from a user action with the app in the foreground:
 * iOS keeps "When In Use" updates alive in the background only if they start in the
 * foreground, and Android forbids starting a location foreground service from the background.
 */
export async function startTracking(): Promise<void> {
  const { status } = useTracking.getState();
  if (status === 'tracking' || status === 'starting') return;
  useTracking.setState({ status: 'starting', error: null });
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') {
      useTracking.setState({ status: 'error', error: t('inflight.permissionDenied') });
      return;
    }
    const id = Crypto.randomUUID();
    await createTrack(id, Date.now());
    useTracking.setState({ trackId: id, points: [], last: null, rejected: 0 });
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
    releaseBarometer?.();
    releaseBarometer = null;
    useTracking.setState({ status: 'error', error: e instanceof Error ? e.message : String(e) });
  }
}

export async function stopTracking(): Promise<void> {
  const { trackId } = useTracking.getState();
  try {
    if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) {
      await Location.stopLocationUpdatesAsync(LOCATION_TASK);
    }
  } finally {
    if (trackId) await endTrack(trackId, Date.now());
    releaseBarometer?.();
    releaseBarometer = null;
    useTracking.setState({ status: 'idle', trackId: null });
  }
}

/** On launch: reattach to a track still running (app reopened mid-flight). */
export async function restoreTracking(): Promise<void> {
  const running = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false);
  const open = await findOpenTrack();
  if (running && open) {
    const points = await loadPoints(open.id);
    useTracking.setState({
      status: 'tracking',
      trackId: open.id,
      points: points.slice(-20_000),
      last: points[points.length - 1] ?? null,
    });
    releaseBarometer ??= await acquireBarometer();
  } else if (open) {
    // Updates stopped without the track being closed (app killed, reboot): close it.
    await endTrack(open.id, Date.now());
  }
}
