import * as Crypto from 'expo-crypto';
import * as Network from 'expo-network';
import * as Location from 'expo-location';
import { localDateString } from '@planar/shared';
import { getFlight, listFlights, listFlightsForBackup, listFlightIdentities, insertRestoredFlights } from '@/db/flights';
import {
  getLoggedTrack,
  insertRestoredTrack,
  listEndedTrackBackupMetadata,
  loadBatterySamples,
  loadPoints,
} from '@/db/tracks';
import { deviceLanguage } from '@/i18n';
import { NetworkRequestError } from '@/network/request';
import {
  discoverPlanarInstance,
  ensureFlightWatchOnInstance,
  requestFlightWatchRemoval,
  getPlanarInstanceCredentials,
  getPlanarInstanceProfile,
  InstanceRequestError,
} from '@/providers/instance';
import { useSettings } from '@/settings/store';
import { isTrackingStopping } from '@/tracking/controller';
import { useTracking } from '@/tracking/store';
import { acquireAppOperationLock, interruptible, isDataResetInProgress, OperationInterruptedError } from '@/tracking/reset-guard';
import { LOCATION_TASK } from '@/tracking/task';
import {
  getBackupFlights,
  getBackupManifest,
  getBackupTrack,
  sendBackupDeletions,
  sendBackupFlights,
  sendBackupTrack,
  BackupApiError,
} from './http';
import { backupStarted, noteAutomaticResult } from './activity';
import {
  BackupResponseError,
  canonicalJson,
  deletionBatch,
  flightRevisionInput,
  mapRemoteFlightIds,
  needsFlightUpload,
  parseFlightPage,
  parseManifest,
  parseTrackBackup,
  selectRestorableFlights,
  shouldSkipForegroundSync,
  shouldSendTrack,
  stableTrackFingerprint,
  type BackupKind,
  type BackupManifest,
  type FlightPage,
  type ManifestRecord,
  type TrackBackupPayload,
} from './pure';
import {
  bindBackupIdentity,
  clearPendingDeletions,
  countLocalFlightsAndTracks,
  getBackupMeta,
  getBackupRecordState,
  getLocalTrackIds,
  getPendingDeletions,
  markBackupAttempt,
  setBackupLastSynced,
  setBackupRecordState,
  setBackupRetryAfter,
} from './storage';

const FOREGROUND_INTERVAL_MS = 15 * 60_000;
const BATCH_SIZE = 200;

export type BackupSyncResult =
  | { kind: 'ok'; flights: number; tracks: number; deletions: number; watches: number; refused: number; tracksSkippedWifi: boolean; usage: BackupManifest['usage']; lastSyncedAt: number }
  | { kind: 'disconnected' | 'automatic-disabled' | 'tracking' | 'offline' | 'invalid-data' | 'unsupported' | 'error' }
  | { kind: 'auth-required' }
  | { kind: 'rate-limited'; retryAt: number }
  | { kind: 'quota-exceeded' };

export interface RestorePreview {
  flights: number;
  tracks: number;
}

export interface RestoreResult extends RestorePreview {
  /** Records this version cannot read, or deleted in the meantime. */
  skipped: number;
  tracksSkippedWifi: boolean;
}

export class BackupOperationError extends Error {
  override name = 'BackupOperationError';

  constructor(readonly result: BackupSyncResult) {
    super(result.kind);
  }
}

interface ReadyConnection {
  credentials: NonNullable<Awaited<ReturnType<typeof getPlanarInstanceCredentials>>>;
  userId: string;
  backupEnabled: boolean;
  watchesEnabled: boolean;
}

class SyncAbort extends Error {
  override name = 'SyncAbort';
  constructor(readonly result: BackupSyncResult) {
    super(result.kind);
  }
}

async function connection(bindIdentity = true): Promise<ReadyConnection> {
  const credentials = await getPlanarInstanceCredentials();
  if (!credentials) throw new SyncAbort({ kind: 'disconnected' });
  const [discovered, profile] = await interruptible(Promise.all([
    discoverPlanarInstance(credentials.url),
    getPlanarInstanceProfile(credentials),
  ]));
  if (discovered.info.api !== 1) throw new SyncAbort({ kind: 'unsupported' });
  if (bindIdentity) await bindBackupIdentity(discovered.url, profile.user.id);
  return {
    credentials,
    userId: profile.user.id,
    backupEnabled: discovered.info.features.backup,
    watchesEnabled: discovered.info.features.watches,
  };
}

async function currentWifiOnly(): Promise<boolean> {
  if (!useSettings.getState().wifiOnly) return true;
  try {
    const state = await Network.getNetworkStateAsync();
    return state.isConnected === true && state.isInternetReachable !== false && state.type === Network.NetworkStateType.WIFI;
  } catch {
    return false;
  }
}

/** Revisions the instance refused, so they are not sent again until the record changes or the app restarts. */
const refusedRevisions = new Set<string>();
const refusalKey = (credentials: ReadyConnection['credentials'], kind: BackupKind, id: string, revision: string) =>
  `${credentials.url} ${kind} ${id} ${revision}`;

async function sha256(text: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, text);
}

async function performBackupSync(options: { automatic: boolean; foreground: boolean }): Promise<BackupSyncResult> {
  const releaseOperation = await acquireAppOperationLock();
  try {
    return await performBackupSyncExclusive(options);
  } finally {
    releaseOperation();
  }
}

async function performBackupSyncExclusive(options: { automatic: boolean; foreground: boolean }): Promise<BackupSyncResult> {
  try {
    await ensureSyncAllowed();
  } catch (error) {
    return resultForError(error);
  }

  let connectionInfo: ReadyConnection;
  try {
    if (options.foreground) {
      connectionInfo = await connection(false);
      const meta = await getBackupMeta();
      const sameIdentity = meta.instance_url === connectionInfo.credentials.url && meta.user_id === connectionInfo.userId;
      if (sameIdentity && shouldSkipForegroundSync(meta.last_attempt_at, Date.now(), FOREGROUND_INTERVAL_MS)) {
        return { kind: 'automatic-disabled' };
      }
      await bindBackupIdentity(connectionInfo.credentials.url, connectionInfo.userId);
      await markBackupAttempt(Date.now());
    } else {
      connectionInfo = await connection();
    }
  } catch (error) {
    return resultForError(error);
  }
  let watches = 0;
  if (connectionInfo.watchesEnabled) {
    try {
      watches = await syncMissingWatches();
    } catch (error) {
      const result = resultForError(error);
      if (result.kind === 'auth-required' || result.kind === 'tracking') return result;
    }
  }
  if (!connectionInfo.backupEnabled) return { kind: 'unsupported' };
  if (options.automatic && !useSettings.getState().autoInstanceBackup) return { kind: 'automatic-disabled' };

  const ended = backupStarted('backup');
  try {
    const now = Date.now();
    const meta = await getBackupMeta();
    if (meta.retry_after !== null && meta.retry_after > now) return { kind: 'rate-limited', retryAt: meta.retry_after };

    ensureSyncAllowedNow();
    const manifest = parseManifest(await getBackupManifest(connectionInfo.credentials));
    let deletions = 0;
    const pending = await getPendingDeletions();
    if (pending.length) {
      await ensureSyncAllowed();
      const batch = deletionBatch(pending);
      await sendBackupDeletions(connectionInfo.credentials, batch.flights, batch.tracks);
      await clearPendingDeletions(pending);
      deletions = pending.length;
    }

    const pendingFlightIds = new Set(pending.filter((item) => item.kind === 'flight').map(({ record_id }) => record_id));
    const pendingTrackIds = new Set(pending.filter((item) => item.kind === 'track').map(({ record_id }) => record_id));
    const remoteFlights = new Map(manifest.flights.map((item) => [item.id, item]));
    const remoteTracks = new Map(manifest.tracks.map((item) => [item.id, item]));
    const { sent: flightsSent, refused: flightsRefused } = await syncFlights(connectionInfo.credentials, remoteFlights, pendingFlightIds);
    const { sent: tracksSent, refused: tracksRefused, skippedWifi } = await syncTracks(connectionInfo.credentials, remoteTracks, pendingTrackIds);
    const lastSyncedAt = Date.now();
    await setBackupLastSynced(lastSyncedAt);
    return {
      kind: 'ok',
      flights: flightsSent,
      tracks: tracksSent,
      deletions,
      watches,
      refused: flightsRefused + tracksRefused,
      tracksSkippedWifi: skippedWifi,
      usage: manifest.usage,
      lastSyncedAt,
    };
  } catch (error) {
    const result = resultForError(error);
    if (result.kind === 'rate-limited') await setBackupRetryAfter(result.retryAt).catch(() => undefined);
    return result;
  } finally {
    ended();
  }
}

async function syncFlights(
  credentials: ReadyConnection['credentials'],
  remote: Map<string, ManifestRecord>,
  pendingIds: Set<string>,
): Promise<{ sent: number; refused: number }> {
  let after: string | null = null;
  let sent = 0;
  let refused = 0;
  while (true) {
    const page = await listFlightsForBackup(after, BATCH_SIZE);
    if (!page.length) break;
    const items: FlightUpload[] = [];
    for (const row of page) {
      if (pendingIds.has(row.id)) continue;
      const data = { ...row } as unknown as Record<string, unknown>;
      const fingerprint = flightRevisionInput(data);
      const state = await getBackupRecordState('flight', row.id);
      const revision = state?.fingerprint === fingerprint ? state.revision : await sha256(fingerprint);
      if (refusedRevisions.has(refusalKey(credentials, 'flight', row.id, revision))) refused++;
      else if (needsFlightUpload({ revision, fingerprint }, remote.get(row.id), state?.fingerprint ?? null)) items.push({ id: row.id, revision, data, fingerprint });
      // Otherwise the instance has another version: what was last synced here stays the reference.
      else if (remote.get(row.id)?.revision === revision) await setBackupRecordState('flight', row.id, revision, fingerprint);
    }
    const accepted = await uploadFlights(credentials, items);
    sent += accepted;
    refused += items.length - accepted;
    after = page[page.length - 1]!.id;
    if (page.length < BATCH_SIZE) break;
  }
  return { sent, refused };
}

interface FlightUpload {
  id: string;
  revision: string;
  data: Record<string, unknown>;
  fingerprint: string;
}

/** The instance refuses a whole request for one bad flight: split it until that flight is alone, then skip it. */
async function uploadFlights(credentials: ReadyConnection['credentials'], items: FlightUpload[]): Promise<number> {
  if (!items.length) return 0;
  await ensureSyncAllowed();
  let response: unknown;
  try {
    response = await sendBackupFlights(credentials, items.map(({ id, revision, data }) => ({ id, revision, data })));
  } catch (error) {
    if (!(error instanceof BackupApiError) || error.outcome !== 'refused') throw error;
    if (items.length === 1) {
      refusedRevisions.add(refusalKey(credentials, 'flight', items[0]!.id, items[0]!.revision));
      return 0;
    }
    const middle = Math.ceil(items.length / 2);
    return await uploadFlights(credentials, items.slice(0, middle)) + await uploadFlights(credentials, items.slice(middle));
  }
  if (!response || typeof response !== 'object' || (response as { saved?: unknown }).saved !== items.length) {
    throw new BackupResponseError('saved');
  }
  for (const item of items) await setBackupRecordState('flight', item.id, item.revision, item.fingerprint);
  return items.length;
}

async function buildTrackBody(
  id: string,
  metadata: { flight_id: string | null; started_at: number; ended_at: number; summary: string | null },
): Promise<{ revision: string; fingerprint: string; payload: Omit<TrackBackupPayload, 'id' | 'revision'> }> {
  const [points, battery] = await Promise.all([loadPoints(id), loadBatterySamples(id)]);
  const payload = {
    track: {
      flight_id: metadata.flight_id,
      started_at: metadata.started_at,
      ended_at: metadata.ended_at,
      summary: metadata.summary,
      simulated: 0 as const,
    },
    points: {
      t: points.map((point) => point.t),
      lat: points.map((point) => point.lat),
      lon: points.map((point) => point.lon),
      alt_gnss_m: points.map((point) => point.altGnssM),
      ground_speed_mps: points.map((point) => point.groundSpeedMps),
      track_deg: points.map((point) => point.trackDeg),
      vertical_speed_mps: points.map((point) => point.verticalSpeedMps),
      pressure_hpa: points.map((point) => point.pressureHpa),
      h_accuracy_m: points.map((point) => point.horizontalAccuracyM),
      source: points.map((point) => point.source),
      phase: points.map((point) => point.phase),
    },
    battery: battery.map((sample) => ({ t: sample.t, level: sample.level, charging: sample.charging ? 1 as const : 0 as const })),
  };
  return { revision: await sha256(canonicalJson(payload)), fingerprint: stableTrackFingerprint(metadata), payload };
}

async function syncTracks(
  credentials: ReadyConnection['credentials'],
  remote: Map<string, ManifestRecord>,
  pendingIds: Set<string>,
): Promise<{ sent: number; refused: number; skippedWifi: boolean }> {
  const metadata = await listEndedTrackBackupMetadata();
  const candidates = metadata.filter((track) => track.simulated === 0 && !pendingIds.has(track.id));
  let sent = 0;
  let refused = 0;
  for (const track of candidates) {
    const fingerprint = stableTrackFingerprint(track);
    const state = await getBackupRecordState('track', track.id);
    if (state?.fingerprint === fingerprint && !shouldSendTrack(state.revision, remote.get(track.id), false)) continue;
    const built = await buildTrackBody(track.id, track);
    if (!shouldSendTrack(built.revision, remote.get(track.id), false)) {
      await setBackupRecordState('track', track.id, built.revision, built.fingerprint);
      continue;
    }
    const refusal = refusalKey(credentials, 'track', track.id, built.revision);
    if (refusedRevisions.has(refusal)) {
      refused++;
      continue;
    }
    if (useSettings.getState().wifiOnly && !(await currentWifiOnly())) return { sent, refused, skippedWifi: true };
    try {
      await ensureSyncAllowed();
      await sendBackupTrack(credentials, track.id, { revision: built.revision, ...built.payload });
    } catch (error) {
      if (!(error instanceof BackupApiError) || error.outcome !== 'refused') throw error;
      refusedRevisions.add(refusal);
      refused++;
      continue;
    }
    await setBackupRecordState('track', track.id, built.revision, built.fingerprint);
    sent++;
  }
  return { sent, refused, skippedWifi: false };
}

async function syncMissingWatches(): Promise<number> {
  const today = new Date();
  const horizon = new Date(today);
  horizon.setDate(horizon.getDate() + 7);
  const { upcoming } = await listFlights(localDateString(today));
  let saved = 0;
  for (const flight of upcoming) {
    await ensureSyncAllowed();
    if (flight.departure_date > localDateString(horizon)) break;
    if (!flight.carrier || !flight.number) continue;
    if (!useSettings.getState().notifyChanges) {
      // Switched off while the instance could not be reached: ask again.
      await interruptible(requestFlightWatchRemoval(flight.id));
      continue;
    }
    const result = await interruptible(ensureFlightWatchOnInstance(flight, deviceLanguage()));
    if (result === 'saved') saved++;
  }
  return saved;
}

async function ensureSyncAllowed(): Promise<void> {
  ensureSyncAllowedNow();
  try {
    if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) throw new SyncAbort({ kind: 'tracking' });
  } catch (error) {
    if (error instanceof SyncAbort) throw error;
    throw new SyncAbort({ kind: 'tracking' });
  }
  // Tracking may have been started during that question: nothing would interrupt the request about to leave.
  ensureSyncAllowedNow();
}

function ensureSyncAllowedNow(): void {
  if (isDataResetInProgress()) throw new SyncAbort({ kind: 'tracking' });
  const tracking = useTracking.getState();
  if (tracking.status === 'tracking' || tracking.status === 'starting' || isTrackingStopping()) {
    throw new SyncAbort({ kind: 'tracking' });
  }
}

function resultForError(error: unknown): BackupSyncResult {
  if (error instanceof SyncAbort) return error.result;
  if (error instanceof OperationInterruptedError) return { kind: 'tracking' };
  if (error instanceof BackupApiError) {
    if (error.outcome === 'rate-limited') return { kind: 'rate-limited', retryAt: error.retryAt ?? Date.now() + 60_000 };
    if (error.outcome === 'auth-required' || error.outcome === 'quota-exceeded' || error.outcome === 'unsupported') return { kind: error.outcome };
    return { kind: 'error' };
  }
  if (error instanceof InstanceRequestError) {
    if (error.status === 401) return { kind: 'auth-required' };
    if (error.reason === 'network') return { kind: 'offline' };
    if (error.reason === 'not-found' || error.reason === 'setup-required') return { kind: 'unsupported' };
    return { kind: 'error' };
  }
  if (error instanceof NetworkRequestError) return { kind: 'offline' };
  if (error instanceof BackupResponseError) return { kind: 'invalid-data' };
  return { kind: 'error' };
}

let activeSync: Promise<BackupSyncResult> | null = null;
let syncAgain = false;

/** Global lock: concurrent triggers coalesce and at most one sync performs network work. */
export function runBackupSync(options: { automatic?: boolean; foreground?: boolean } = {}): Promise<BackupSyncResult> {
  const automatic = options.automatic ?? false;
  if (activeSync) {
    syncAgain = true;
    return activeSync;
  }
  activeSync = (async () => {
    let result: BackupSyncResult;
    do {
      syncAgain = false;
      result = await performBackupSync({ automatic, foreground: options.foreground ?? false });
    } while (syncAgain && result.kind === 'ok');
    if (automatic) noteAutomaticResult(result);
    return result;
  })().finally(() => {
    activeSync = null;
  });
  return activeSync;
}

let scheduled: ReturnType<typeof setTimeout> | null = null;

export function requestAutomaticBackupSync(): void {
  if (scheduled) clearTimeout(scheduled);
  scheduled = setTimeout(() => {
    scheduled = null;
    void runBackupSync({ automatic: true });
  }, 350);
}

export async function runForegroundBackupSync(): Promise<BackupSyncResult> {
  return runBackupSync({ automatic: true, foreground: true });
}

async function readRestoreManifest(bindIdentity = true): Promise<{ connection: ReadyConnection; manifest: BackupManifest }> {
  const connectionInfo = await connection(bindIdentity);
  if (!connectionInfo.backupEnabled) throw new SyncAbort({ kind: 'unsupported' });
  const meta = await getBackupMeta();
  if (meta.instance_url === connectionInfo.credentials.url && meta.user_id === connectionInfo.userId &&
      meta.retry_after !== null && meta.retry_after > Date.now()) {
    throw new BackupApiError(429, 'rate-limited', meta.retry_after);
  }
  const manifest = parseManifest(await getBackupManifest(connectionInfo.credentials));
  return { connection: connectionInfo, manifest };
}

async function readRemoteFlightPages(credentials: ReadyConnection['credentials']): Promise<Omit<FlightPage, 'next'>> {
  const items: FlightPage['items'] = [];
  let skipped = 0;
  let after: string | null = null;
  const visited = new Set<string>();
  while (true) {
    const page = parseFlightPage(await getBackupFlights(credentials, after));
    items.push(...page.items);
    skipped += page.skipped;
    if (page.next === null) break;
    if (visited.has(page.next) || page.next === after) throw new BackupResponseError('flight-page');
    visited.add(page.next);
    after = page.next;
  }
  return { items, skipped };
}

export async function previewBackupRestore(): Promise<RestorePreview> {
  try {
    const { connection: connectionInfo, manifest } = await readRestoreManifest(false);
    const [remoteFlights, localFlights, localTracks] = await Promise.all([
      readRemoteFlightPages(connectionInfo.credentials),
      listFlightIdentities(),
      getLocalTrackIds(),
    ]);
    const availableFlights = remoteFlights.items.filter((flight) => !manifest.flights.find((record) => record.id === flight.id)?.deleted);
    const missingFlights = selectRestorableFlights(availableFlights.map(({ id, data }) => ({ id, external_key: data.external_key as string | null })), localFlights);
    const missingTracks = manifest.tracks.filter((track) => !track.deleted && !localTracks.has(track.id));
    return { flights: missingFlights.length, tracks: missingTracks.length };
  } catch (error) {
    throw new BackupOperationError(resultForError(error));
  }
}

export async function restoreBackupData(): Promise<RestoreResult> {
  const releaseOperation = await acquireAppOperationLock();
  const ended = backupStarted('restore');
  try {
    await ensureSyncAllowed();
    const { connection: connectionInfo, manifest } = await readRestoreManifest();
    ensureSyncAllowedNow();
    const localFlights = await listFlightIdentities();
    const remoteFlights = await readRemoteFlightPages(connectionInfo.credentials);
    const availableFlights = remoteFlights.items.filter((flight) => !manifest.flights.find((record) => record.id === flight.id)?.deleted);
    const flightIdMap = mapRemoteFlightIds(
      availableFlights.map(({ id, data }) => ({ id, external_key: data.external_key as string | null })),
      localFlights,
    );
    const restorable = selectRestorableFlights(
      availableFlights.map((flight) => ({ ...flight, external_key: flight.data.external_key as string | null })),
      localFlights,
    );
    let addedFlights = 0;
    for (let offset = 0; offset < restorable.length; offset += BATCH_SIZE) {
      const page = restorable.slice(offset, offset + BATCH_SIZE);
      // The response page was fully validated before any row in it is written.
      const inserted = await insertRestoredFlights(page.map(({ data }) => data));
      addedFlights += inserted.length;
      for (const row of inserted) {
        const remote = page.find((item) => item.id === row.id);
        const local = await getFlight(row.id);
        if (remote && local) await setBackupRecordState('flight', row.id, remote.revision, flightRevisionInput({ ...local }));
      }
    }

    const localTrackIds = await getLocalTrackIds();
    const remoteTracks = manifest.tracks.filter((track) => !track.deleted && !localTrackIds.has(track.id));
    let addedTracks = 0;
    let skipped = remoteFlights.skipped;
    let tracksSkippedWifi = false;
    for (const item of remoteTracks) {
      if (useSettings.getState().wifiOnly && !(await currentWifiOnly())) {
        tracksSkippedWifi = true;
        break;
      }
      ensureSyncAllowedNow();
      let payload: TrackBackupPayload;
      try {
        // Saved again since the manifest was read, it is still the right track: its own revision counts.
        payload = parseTrackBackup(await getBackupTrack(connectionInfo.credentials, item.id), item.id);
      } catch (error) {
        // Deleted meanwhile, or unreadable here: the other tracks matter more.
        if (!(error instanceof BackupResponseError) && !(error instanceof BackupApiError && error.status === 404)) throw error;
        skipped++;
        continue;
      }
      const localFlightId = payload.track.flight_id === null ? null : flightIdMap.get(payload.track.flight_id) ?? payload.track.flight_id;
      const localPayload = localFlightId === payload.track.flight_id
        ? payload
        : { ...payload, track: { ...payload.track, flight_id: localFlightId } };
      const inserted = await insertRestoredTrack(localPayload);
      if (!inserted) continue;
      addedTracks++;
      const local = await getLoggedTrack(payload.id);
      if (local?.ended_at !== null && local) {
        const fingerprint = stableTrackFingerprint(local);
        await setBackupRecordState('track', payload.id, payload.revision, fingerprint);
      }
      localTrackIds.add(item.id);
    }
    return { flights: addedFlights, tracks: addedTracks, skipped, tracksSkippedWifi };
  } catch (error) {
    throw new BackupOperationError(resultForError(error));
  } finally {
    ended();
    releaseOperation();
  }
}

export async function initialRestoreOfferAvailable(): Promise<boolean> {
  const local = await countLocalFlightsAndTracks();
  if (local.flights > 0) return false;
  try {
    const { manifest } = await readRestoreManifest(false);
    return manifest.flights.some((flight) => !flight.deleted) || manifest.tracks.some((track) => !track.deleted);
  } catch {
    return false;
  }
}
