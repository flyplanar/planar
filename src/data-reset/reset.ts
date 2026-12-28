import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Directory, File, Paths } from 'expo-file-system';
import { Storage } from 'expo-sqlite/kv-store';
import { STATUS_PROVIDERS } from '@planar/shared';
import { PHOTOS_DIRECTORY } from '@/flights/photos';
import { TOLD_ENCOUNTERS_KEY } from '@/notifications/encounter-alerts';
import { getAppDb } from '@/db/app-db';
import { serialWrite } from '@/db/serial-write';
import { clearAirlineMemoryCache } from '@/db/airlines';
import { clearScannedPass } from '@/boarding/store';
import { forgetRisk } from '@/network/instance-trust';
import { eraseFriendsEverywhere, withFriendsPaused } from '@/friends/sync';
import { t } from '@/i18n';
import { withRemindersPaused } from '@/notifications/reminders';
import { resetManifest } from '@/packs/manager';
import { usePrepare } from '@/packs/store';
import { clearTerrainMemoryCache } from '@/packs/terrain';
import { withPackResetLock } from '@/packs/run';
import { clearFlightStatusMemoryCache } from '@/providers/flight-status';
import { clearAircraftPhotoMemoryCache } from '@/providers/aircraft-photo';
import { clearInboundMemoryCache } from '@/providers/inbound';
import { clearApiUsage } from '@/providers/usage';
import { clearIncomingAircraftMemoryCache } from '@/providers/incoming-aircraft';
import { clearLiveAircraft } from '@/providers/live-aircraft';
import { clearCurrentAircraftMemoryCache } from '@/providers/current-aircraft';
import { resetSettingsToDefaults } from '@/settings/store';
import { resetTrackingMemory, useTracking } from '@/tracking/store';
import { acquireAppOperationLock, acquireDataResetLock } from '@/tracking/reset-guard';
import { LOCATION_TASK } from '@/tracking/task';
import { isTrackingStopping } from '@/tracking/controller';
import { flushRecorder } from '@/tracking/recorder';
import { clearLogbookMapMemoryCache } from '@/logbook/map-data';
import { deleteCachedShareExports } from '@/logbook/export';
import { withOfflineMapReset } from '@/map/offline-assets';
import { endAllFlightActivities } from '@/widgets/live-activity';
import { clearNextFlightWidget } from '@/widgets/reset';
import { withWidgetUpdatesPaused } from '@/widgets/sync';
import { forgetFlightWatch, requestFlightWatchRemoval } from '@/providers/instance';
import { executeResetSteps, type ResetFailure, type ResetScope, type ResetStep } from './reset-plan';

const PROVIDER_KEY_NAMES: readonly string[] = STATUS_PROVIDERS
  .filter((provider) => provider !== 'instance')
  .map((provider) => `planar.${provider}.key`);
const INSTANCE_URL_KEY = 'planar.instance.url';
const INSTANCE_TOKEN_KEY = 'planar.instance.key';
const CRASH_REPORT_KEY = 'crash.last';

export interface DataSummary {
  flights: number;
  tracks: number;
  offlineMapBytes: number;
  /** Count only; credential contents never leave SecureStore. */
  providerKeyCount: number;
}

export interface ResetResult {
  failures: ResetFailure[];
}

/** Thrown before any operation if GNSS recording or its startup is in progress. */
export class TrackingActiveError extends Error {
  readonly code = 'tracking_active';
  override name = 'TrackingActiveError';

  constructor() {
    super('Stop the current flight recording before deleting data.');
  }
}

/** Thrown when the OS cannot confirm whether location recording has stopped. */
export class TrackingStateUnavailableError extends Error {
  readonly code = 'tracking_state_unavailable';
  override name = 'TrackingStateUnavailableError';

  constructor() {
    super('Planar could not confirm that location tracking has stopped.');
  }
}

export async function getDataSummary(): Promise<DataSummary> {
  const db = await getAppDb();
  const [flightRow, trackRow, providerKeys, offlineMapBytes] = await Promise.all([
    db.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM flights'),
    db.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM tracks'),
    Promise.all(PROVIDER_KEY_NAMES.map((key) => SecureStore.getItemAsync(key))),
    offlineMapBytesOnDisk(),
  ]);
  return {
    flights: flightRow?.count ?? 0,
    tracks: trackRow?.count ?? 0,
    offlineMapBytes,
    providerKeyCount: providerKeys.filter(Boolean).length,
  };
}

export async function resetData(scope: ResetScope): Promise<ResetResult> {
  const releaseResetLock = acquireDataResetLock();
  let releaseOperation: (() => void) | null = null;
  try {
    releaseOperation = await acquireAppOperationLock();
    await assertTrackingInactive();

    const run = async () => {
      await assertTrackingInactive();
      return executeResetSteps(scope, (step) => performStep(step));
    };
    const failures = await withPackResetLock(() =>
      withRemindersPaused(() =>
        withWidgetUpdatesPaused(() => withFriendsPaused(() => (scope === 'everything' ? withOfflineMapReset(run) : run()))),
      ),
    );
    return { failures };
  } finally {
    releaseOperation?.();
    releaseResetLock();
    if (useTracking.getState().error === t('inflight.resetInProgress')) useTracking.setState({ error: null });
  }
}

async function performStep(step: ResetStep): Promise<void> {
  switch (step) {
    case 'remote-watches':
      await requestRemovalOfRemoteWatches();
      return;
    case 'friends':
      await eraseFriendsEverywhere();
      return;
    case 'notifications':
      await attemptAll([
        () => Notifications.cancelAllScheduledNotificationsAsync(),
        () => Notifications.dismissAllNotificationsAsync(),
      ]);
      return;
    case 'live-activity':
      await endAllFlightActivities();
      return;
    case 'widget':
      await clearNextFlightWidget();
      return;
    case 'pack-files':
      await attemptAll([
        () => deleteDirectory(new Directory(Paths.document, 'packs')),
        () => deleteDirectory(new Directory(Paths.document, 'map')),
      ]);
      return;
    case 'pack-rows':
      await deleteAllPackRows();
      return;
    case 'pack-caches':
      resetManifest();
      clearTerrainMemoryCache();
      usePrepare.setState({ byFlight: {} });
      return;
    case 'raw-recordings':
      await flushAndDeleteRawRecordings();
      return;
    case 'raw-share-cache':
      deleteDirectory(new Directory(Paths.cache, 'raw-share'));
      return;
    case 'share-exports':
      await deleteCachedShareExports();
      return;
    case 'share-cache':
      emptyCache();
      return;
    case 'flight-pack-files':
      await deleteFlightPackFiles();
      return;
    case 'flight-pack-rows':
      await deleteFlightPackRows();
      return;
    case 'flights-and-tracks-db':
      await deleteFlightsAndTracks();
      return;
    case 'tracking-memory':
      resetTrackingMemory();
      return;
    case 'credentials':
      await deleteCredentials();
      clearApiUsage();
      return;
    case 'settings':
      resetSettingsToDefaults();
      return;
    case 'crash-report':
      Storage.removeItemSync(CRASH_REPORT_KEY);
      return;
    case 'memory-caches':
      clearMemoryCaches();
      return;
  }
}

async function offlineMapBytesOnDisk(): Promise<number> {
  const sizeOf = async (directory: Directory): Promise<number> => {
    if (!directory.exists) return 0;
    let bytes = 0;
    for (const entry of directory.list()) {
      if (entry instanceof File) bytes += entry.size;
      else if (entry instanceof Directory) bytes += await sizeOf(entry);
    }
    return bytes;
  };
  return (await Promise.all([
    sizeOf(new Directory(Paths.document, 'packs')),
    sizeOf(new Directory(Paths.document, 'map')),
  ])).reduce((total, size) => total + size, 0);
}

async function requestRemovalOfRemoteWatches(): Promise<void> {
  const db = await getAppDb();
  const flights = await db.getAllAsync<{ id: string }>('SELECT id FROM flights');
  const results = await Promise.allSettled(flights.map(async ({ id }) => {
    try {
      await requestFlightWatchRemoval(id);
    } catch (error) {
      throw new Error(`${id}: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      // Local cleanup must still complete if the remote instance is unreachable.
      await forgetFlightWatch(id);
    }
  }));
  const failures = results.flatMap((result) => (result.status === 'rejected' ? [String(result.reason)] : []));
  if (failures.length) throw new Error(failures.join('; '));
}

async function deleteAllPackRows(): Promise<void> {
  const db = await getAppDb();
  await db.runAsync('DELETE FROM packs');
}

async function deleteFlightPackRows(): Promise<void> {
  const db = await getAppDb();
  await db.runAsync("DELETE FROM packs WHERE kind <> 'world'");
}

async function deleteFlightPackFiles(): Promise<void> {
  const dir = new Directory(Paths.document, 'packs');
  if (!dir.exists) return;
  const failures: string[] = [];
  for (const entry of dir.list()) {
    if (entry instanceof File && /^world-.+\.pmtiles$/.test(entry.name)) continue;
    try {
      entry.delete();
    } catch (error) {
      failures.push(`${entry.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (failures.length) throw new Error(failures.join('; '));
}

async function flushAndDeleteRawRecordings(): Promise<void> {
  const failures: string[] = [];
  try {
    await flushRecorder();
  } catch (error) {
    failures.push(`flush: ${error instanceof Error ? error.message : String(error)}`);
  }
  try {
    deleteDirectory(new Directory(Paths.document, 'raw'));
  } catch (error) {
    failures.push(`files: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (failures.length) throw new Error(failures.join('; '));
}

async function deleteFlightsAndTracks(): Promise<void> {
  const db = await getAppDb();
  const failures: string[] = [];
  try {
    await db.execAsync('PRAGMA secure_delete = ON');
  } catch (error) {
    failures.push(`secure delete: ${error instanceof Error ? error.message : String(error)}`);
  }
  try {
    await serialWrite(() => db.withTransactionAsync(async () => {
      await db.execAsync(`
        DELETE FROM flight_status;
        DELETE FROM status_attempts;
        DELETE FROM flight_history_state;
        DELETE FROM track_points;
        DELETE FROM track_battery_samples;
        DELETE FROM tracks;
        DELETE FROM flight_photos;
        DELETE FROM flights;
        DELETE FROM backup_record_state;
        DELETE FROM backup_deletion_queue;
        UPDATE backup_meta SET instance_url = NULL, user_id = NULL, last_attempt_at = NULL, last_synced_at = NULL, retry_after = NULL WHERE id = 1;
      `);
    }));
  } catch (error) {
    failures.push(`rows: ${error instanceof Error ? error.message : String(error)}`);
  }
  try {
    deleteDirectory(new Directory(Paths.document, PHOTOS_DIRECTORY));
    await Storage.removeItem(TOLD_ENCOUNTERS_KEY);
  } catch (error) {
    failures.push(`photos: ${error instanceof Error ? error.message : String(error)}`);
  }
  try {
    await db.execAsync('PRAGMA wal_checkpoint(TRUNCATE); VACUUM;');
  } catch (error) {
    failures.push(`database cleanup: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (failures.length) throw new Error(failures.join('; '));
}

async function deleteCredentials(): Promise<void> {
  await Promise.all([
    ...PROVIDER_KEY_NAMES.map((key) => SecureStore.deleteItemAsync(key)),
    SecureStore.deleteItemAsync(INSTANCE_URL_KEY),
    SecureStore.deleteItemAsync(INSTANCE_TOKEN_KEY),
    forgetRisk(),
  ]);
}

async function assertTrackingInactive(): Promise<void> {
  const status = useTracking.getState().status;
  if (status === 'tracking' || status === 'starting' || isTrackingStopping()) throw new TrackingActiveError();
  let running: boolean;
  try {
    running = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK);
  } catch {
    throw new TrackingStateUnavailableError();
  }
  if (running) throw new TrackingActiveError();
}

function clearMemoryCaches(): void {
  const failures: string[] = [];
  for (const [name, clear] of [
    ['manifest', resetManifest],
    ['terrain', clearTerrainMemoryCache],
    ['airlines', clearAirlineMemoryCache],
    ['flight status', clearFlightStatusMemoryCache],
    ['previous flights', clearInboundMemoryCache],
    ['incoming aircraft', clearIncomingAircraftMemoryCache],
    ['aircraft photos', clearAircraftPhotoMemoryCache],
    ['current aircraft', clearCurrentAircraftMemoryCache],
    ['live aircraft', clearLiveAircraft],
    ['logbook map', clearLogbookMapMemoryCache],
    ['flight preparation', () => usePrepare.setState({ byFlight: {} })],
    ['boarding pass handoff', clearScannedPass],
  ] as const) {
    try {
      clear();
    } catch (error) {
      failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (failures.length) throw new Error(failures.join('; '));
}

function deleteDirectory(directory: Directory): void {
  if (directory.exists) directory.delete();
}

/** Not personal, and in use: the bundled world map and its source asset, and the system's shader caches. */
const KEPT_IN_CACHE = /^(?:map$|ExponentAsset-|com\.apple\.)/;

/** Empty the cache folder without removing it. */
function emptyCache(): void {
  const cache = new Directory(Paths.cache);
  if (!cache.exists) return;
  const failures: string[] = [];
  for (const entry of cache.list()) {
    if (KEPT_IN_CACHE.test(entry.name)) continue;
    try {
      entry.delete();
    } catch (error) {
      failures.push(`${entry.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (failures.length) throw new Error(failures.join('; '));
}

async function attemptAll(steps: readonly (() => Promise<unknown> | unknown)[]): Promise<void> {
  const results = await Promise.allSettled(steps.map((step) => Promise.resolve().then(step)));
  const failures = results.flatMap((result) => (result.status === 'rejected' ? [String(result.reason)] : []));
  if (failures.length) throw new Error(failures.join('; '));
}
