import type { TrackPoint } from '@planar/shared';
import type { TrackBackupPayload } from '@/backup/pure';
import { getAppDb } from './app-db';
import { serialWrite } from './serial-write';

export function createTrack(id: string, startedAt: number, flightId: string | null = null, simulated = false): Promise<void> {
  return serialWrite(async () => {
    const db = await getAppDb();
    await db.runAsync('INSERT INTO tracks (id, flight_id, started_at, simulated) VALUES (?, ?, ?, ?)', [
      id,
      flightId,
      startedAt,
      simulated ? 1 : 0,
    ]);
  });
}

export function endTrack(id: string, endedAt: number): Promise<void> {
  return serialWrite(async () => {
    const db = await getAppDb();
    const result = await db.runAsync('UPDATE tracks SET ended_at = ? WHERE id = ? AND ended_at IS NULL', [endedAt, id]);
    if (result.changes > 0) notifyBackupChange();
  });
}

/** Remove a track that never started recording (start failed before any point). */
export function deleteTrack(id: string): Promise<void> {
  return serialWrite(async () => {
    const db = await getAppDb();
    await db.runAsync('DELETE FROM tracks WHERE id = ?', [id]);
  });
}

/** Delete a track at the user's request and queue its remote tombstone atomically. */
export function deleteTrackForUser(id: string): Promise<void> {
  return serialWrite(async () => {
    const db = await getAppDb();
    await db.withTransactionAsync(async () => {
      const track = await db.getFirstAsync<{ simulated: number }>('SELECT simulated FROM tracks WHERE id = ?', [id]);
      if (!track) return;
      if (track.simulated === 0) {
        await db.runAsync(
          `INSERT INTO backup_deletion_queue (kind, record_id, queued_at) VALUES ('track', ?, ?)
           ON CONFLICT(kind, record_id) DO UPDATE SET queued_at = MAX(excluded.queued_at, backup_deletion_queue.queued_at + 1)`,
          [id, Date.now()],
        );
      }
      await db.runAsync("DELETE FROM backup_record_state WHERE kind = 'track' AND record_id = ?", [id]);
      await db.runAsync('DELETE FROM tracks WHERE id = ?', [id]);
    });
    notifyBackupChange();
  });
}

/**
 * Close every open track except `keepId`, at its last recorded point (or its start when it has
 * none) — not at the time the app happens to be reopened.
 */
export function closeStaleTracks(keepId: string | null): Promise<void> {
  return serialWrite(async () => {
    const db = await getAppDb();
    const result = await db.runAsync(
      `UPDATE tracks
          SET ended_at = COALESCE((SELECT MAX(t) FROM track_points WHERE track_id = tracks.id), started_at)
        WHERE ended_at IS NULL AND id IS NOT ?`,
      [keepId],
    );
    if (result.changes > 0) notifyBackupChange();
  });
}

/** Last recorded point of a track, to re-seed the fix gate after a relaunch. */
export async function lastPoint(trackId: string): Promise<TrackPoint | null> {
  const db = await getAppDb();
  const row = await db.getFirstAsync<PointRow>(
    'SELECT * FROM track_points WHERE track_id = ? ORDER BY t DESC LIMIT 1',
    [trackId],
  );
  return row ? fromRow(row) : null;
}

/** Most recent track that was never closed (e.g. the app was killed mid-flight). */
export async function findOpenTrack(): Promise<{ id: string; started_at: number; flight_id: string | null } | null> {
  const db = await getAppDb();
  return db.getFirstAsync<{ id: string; started_at: number; flight_id: string | null }>(
    'SELECT id, started_at, flight_id FROM tracks WHERE ended_at IS NULL ORDER BY started_at DESC LIMIT 1',
  );
}

export function appendPoints(trackId: string, points: readonly TrackPoint[]): Promise<void> {
  if (!points.length) return Promise.resolve();
  return serialWrite(async () => {
    const db = await getAppDb();
    await db.withTransactionAsync(async () => {
      const stmt = await db.prepareAsync(
        `INSERT OR IGNORE INTO track_points
         (track_id, t, lat, lon, alt_gnss_m, ground_speed_mps, track_deg, vertical_speed_mps,
          pressure_hpa, h_accuracy_m, source, phase)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      try {
        for (const p of points) {
          await stmt.executeAsync([
            trackId,
            p.t,
            p.lat,
            p.lon,
            p.altGnssM,
            p.groundSpeedMps,
            p.trackDeg,
            p.verticalSpeedMps,
            p.pressureHpa,
            p.horizontalAccuracyM,
            p.source,
            p.phase,
          ]);
        }
      } finally {
        await stmt.finalizeAsync();
      }
    });
  });
}

interface PointRow {
  t: number;
  lat: number;
  lon: number;
  alt_gnss_m: number | null;
  ground_speed_mps: number | null;
  track_deg: number | null;
  vertical_speed_mps: number | null;
  pressure_hpa: number | null;
  h_accuracy_m: number | null;
  source: TrackPoint['source'];
  phase: TrackPoint['phase'];
}

export async function loadPoints(trackId: string): Promise<TrackPoint[]> {
  const db = await getAppDb();
  const rows = await db.getAllAsync<PointRow>('SELECT * FROM track_points WHERE track_id = ? ORDER BY t', [trackId]);
  return rows.map(fromRow);
}

function fromRow(r: PointRow): TrackPoint {
  return {
    t: r.t,
    lat: r.lat,
    lon: r.lon,
    altGnssM: r.alt_gnss_m,
    groundSpeedMps: r.ground_speed_mps,
    trackDeg: r.track_deg,
    verticalSpeedMps: r.vertical_speed_mps,
    pressureHpa: r.pressure_hpa,
    horizontalAccuracyM: r.h_accuracy_m,
    source: r.source,
    phase: r.phase,
  };
}

export interface LoggedTrack {
  id: string;
  flight_id: string | null;
  started_at: number;
  ended_at: number;
  summary: string | null;
  simulated: number;
  dep_code: string | null;
  arr_code: string | null;
  carrier: string | null;
  airline_name: string | null;
  aircraft_type: string | null;
  dep_lat: number | null;
  dep_lon: number | null;
  arr_lat: number | null;
  arr_lon: number | null;
}

/** Ended tracks, most recent first, with their flight's route when known. */
export async function listEndedTracks(): Promise<LoggedTrack[]> {
  const db = await getAppDb();
  return db.getAllAsync<LoggedTrack>(
    `SELECT t.id, t.flight_id, t.started_at, t.ended_at, t.summary, t.simulated, f.dep_code, f.arr_code,
            f.carrier, f.airline_name, f.aircraft_type, f.dep_lat, f.dep_lon, f.arr_lat, f.arr_lon
       FROM tracks t LEFT JOIN flights f ON f.id = t.flight_id
      WHERE t.ended_at IS NOT NULL
      ORDER BY t.started_at DESC`,
  );
}

/** Whether a flight already has a path, recorded here or fetched, even one still being recorded. */
export async function hasTrack(flightId: string): Promise<boolean> {
  const db = await getAppDb();
  return (await db.getFirstAsync('SELECT 1 FROM tracks WHERE flight_id = ? AND simulated = 0', [flightId])) !== null;
}

/** The real path of a flight, the longest one if tracking was split. */
export async function flightTrackId(flightId: string): Promise<string | null> {
  const db = await getAppDb();
  const row = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM tracks WHERE flight_id = ? AND simulated = 0 AND ended_at IS NOT NULL ORDER BY ended_at - started_at DESC LIMIT 1',
    [flightId],
  );
  return row?.id ?? null;
}

/**
 * Save the path a provider gives for a finished flight. Its id comes from the flight, so that two
 * phones of the same person do not each add one to the instance.
 */
export async function saveFlownTrack(flightId: string, points: readonly TrackPoint[], summary: object): Promise<void> {
  const column = <K extends keyof TrackPoint>(key: K) => points.map((point) => point[key]);
  await insertRestoredTrack({
    id: `flown-${flightId}`,
    revision: '',
    track: { flight_id: flightId, started_at: points[0]!.t, ended_at: points.at(-1)!.t, summary: JSON.stringify(summary), simulated: 0 },
    points: {
      t: column('t'),
      lat: column('lat'),
      lon: column('lon'),
      alt_gnss_m: column('altGnssM'),
      ground_speed_mps: column('groundSpeedMps'),
      track_deg: column('trackDeg'),
      vertical_speed_mps: column('verticalSpeedMps'),
      pressure_hpa: column('pressureHpa'),
      h_accuracy_m: column('horizontalAccuracyM'),
      source: column('source'),
      phase: column('phase'),
    },
    battery: [],
  }, true);
}

/** Metadata read without point arrays; an unchanged ended track needs no re-read. */
export async function listEndedTrackBackupMetadata(): Promise<{
  id: string;
  flight_id: string | null;
  started_at: number;
  ended_at: number;
  summary: string | null;
  simulated: number;
}[]> {
  const db = await getAppDb();
  return db.getAllAsync(
    'SELECT id, flight_id, started_at, ended_at, summary, simulated FROM tracks WHERE ended_at IS NOT NULL ORDER BY id',
  );
}

/** Restore one validated track and its points through the shared serialized write queue. `withFlight`: only while its flight still exists. */
export function insertRestoredTrack(payload: TrackBackupPayload, withFlight = false): Promise<boolean> {
  return serialWrite(async () => {
    const db = await getAppDb();
    let inserted = false;
    await db.withTransactionAsync(async () => {
      if (withFlight && !(await db.getFirstAsync('SELECT 1 FROM flights WHERE id = ?', [payload.track.flight_id]))) return;
      const result = await db.runAsync(
        'INSERT OR IGNORE INTO tracks (id, flight_id, started_at, ended_at, summary, simulated) VALUES (?, ?, ?, ?, ?, 0)',
        [payload.id, payload.track.flight_id, payload.track.started_at, payload.track.ended_at, payload.track.summary],
      );
      if (result.changes === 0) return;
      inserted = true;
      const pointStatement = await db.prepareAsync(
        `INSERT INTO track_points
         (track_id, t, lat, lon, alt_gnss_m, ground_speed_mps, track_deg, vertical_speed_mps,
          pressure_hpa, h_accuracy_m, source, phase)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const batteryStatement = await db.prepareAsync(
        'INSERT INTO track_battery_samples (track_id, t, level, charging) VALUES (?, ?, ?, ?)',
      );
      try {
        for (let index = 0; index < payload.points.t.length; index++) {
          await pointStatement.executeAsync([
            payload.id,
            payload.points.t[index]!,
            payload.points.lat[index]!,
            payload.points.lon[index]!,
            payload.points.alt_gnss_m[index]!,
            payload.points.ground_speed_mps[index]!,
            payload.points.track_deg[index]!,
            payload.points.vertical_speed_mps[index]!,
            payload.points.pressure_hpa[index]!,
            payload.points.h_accuracy_m[index]!,
            payload.points.source[index]!,
            payload.points.phase[index]!,
          ]);
        }
        for (const sample of payload.battery) {
          await batteryStatement.executeAsync([payload.id, sample.t, sample.level, sample.charging]);
        }
      } finally {
        await pointStatement.finalizeAsync();
        await batteryStatement.finalizeAsync();
      }
    });
    if (inserted) notifyBackupChange();
    return inserted;
  });
}

export async function getLoggedTrack(id: string): Promise<LoggedTrack | null> {
  const db = await getAppDb();
  return db.getFirstAsync<LoggedTrack>(
    `SELECT t.id, t.flight_id, t.started_at, t.ended_at, t.summary, t.simulated, f.dep_code, f.arr_code,
            f.carrier, f.airline_name, f.aircraft_type, f.dep_lat, f.dep_lon, f.arr_lat, f.arr_lon
       FROM tracks t LEFT JOIN flights f ON f.id = t.flight_id WHERE t.id = ?`,
    [id],
  );
}

export function saveTrackSummary(id: string, summary: unknown): Promise<void> {
  return serialWrite(async () => {
    const db = await getAppDb();
    const result = await db.runAsync('UPDATE tracks SET summary = ? WHERE id = ?', [JSON.stringify(summary), id]);
    if (result.changes > 0) notifyBackupChange();
  });
}

function notifyBackupChange(): void {
  void import('@/backup/sync').then(({ requestAutomaticBackupSync }) => requestAutomaticBackupSync()).catch(() => undefined);
}

export interface TrackBatterySample {
  t: number;
  level: number;
  charging: boolean;
}

export function recordBatterySample(trackId: string, sample: TrackBatterySample): Promise<void> {
  return serialWrite(async () => {
    const db = await getAppDb();
    await db.runAsync(
      'INSERT OR REPLACE INTO track_battery_samples (track_id, t, level, charging) VALUES (?, ?, ?, ?)',
      [trackId, sample.t, sample.level, sample.charging ? 1 : 0],
    );
  });
}

export async function loadBatterySamples(trackId: string): Promise<TrackBatterySample[]> {
  const db = await getAppDb();
  const rows = await db.getAllAsync<{ t: number; level: number; charging: number }>(
    'SELECT t, level, charging FROM track_battery_samples WHERE track_id = ? ORDER BY t',
    [trackId],
  );
  return rows.map(({ t, level, charging }) => ({ t, level, charging: charging !== 0 }));
}

/** Route of a logged track, with airport coordinates, for the map of all flights. */
export interface TrackRoute {
  id: string;
  dep_code: string;
  dep_lat: number;
  dep_lon: number;
  arr_code: string;
  arr_lat: number;
  arr_lon: number;
}

/** Airports of every ended track linked to a flight. */
export async function listTrackRoutes(): Promise<TrackRoute[]> {
  const db = await getAppDb();
  return db.getAllAsync<TrackRoute>(
    `SELECT t.id, f.dep_code, f.dep_lat, f.dep_lon, f.arr_code, f.arr_lat, f.arr_lon
       FROM tracks t JOIN flights f ON f.id = t.flight_id
      WHERE t.ended_at IS NOT NULL`,
  );
}

/**
 * Positions of a track thinned in SQL to about `maxPoints` (every Nth row in time order, last
 * point kept), so drawing many tracks does not pull every recorded fix over the bridge.
 */
export async function loadPointsDecimated(trackId: string, maxPoints: number): Promise<{ lat: number; lon: number }[]> {
  const db = await getAppDb();
  const max = Math.max(2, Math.floor(maxPoints));
  return db.getAllAsync<{ lat: number; lon: number }>(
    `SELECT lat, lon FROM (
       SELECT lat, lon, t, ROW_NUMBER() OVER (ORDER BY t) - 1 AS rn, COUNT(*) OVER () AS n
         FROM track_points WHERE track_id = ?)
      WHERE rn % MAX(1, (n + ? - 1) / ?) = 0 OR rn = n - 1
      ORDER BY t`,
    [trackId, max - 1, max],
  );
}
