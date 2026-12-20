import type { TrackPoint } from '@planar/shared';
import { getAppDb } from './app-db';

export async function createTrack(id: string, startedAt: number): Promise<void> {
  const db = await getAppDb();
  await db.runAsync('INSERT INTO tracks (id, started_at) VALUES (?, ?)', [id, startedAt]);
}

export async function endTrack(id: string, endedAt: number): Promise<void> {
  const db = await getAppDb();
  await db.runAsync('UPDATE tracks SET ended_at = ? WHERE id = ? AND ended_at IS NULL', [endedAt, id]);
}

/** Most recent track that was never closed (e.g. the app was killed mid-flight). */
export async function findOpenTrack(): Promise<{ id: string; started_at: number } | null> {
  const db = await getAppDb();
  return db.getFirstAsync<{ id: string; started_at: number }>(
    'SELECT id, started_at FROM tracks WHERE ended_at IS NULL ORDER BY started_at DESC LIMIT 1',
  );
}

export async function appendPoints(trackId: string, points: readonly TrackPoint[]): Promise<void> {
  if (!points.length) return;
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
  return rows.map((r) => ({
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
  }));
}
