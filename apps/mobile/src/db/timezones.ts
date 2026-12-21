/** IANA timezone polygons loaded from their separate offline database asset. */
import { Asset } from 'expo-asset';
import * as SQLite from 'expo-sqlite';
import { Storage } from 'expo-sqlite/kv-store';
import { timezonesAlongTrack, type TimezoneArea, type TimezoneOnTrack } from '@planar/stats';
import { loadPointsDecimated } from './tracks';

const TIMEZONES_ASSET: number = require('../../assets/data/timezones.db');
const DB_NAME = 'timezones.db';
const HASH_KEY = 'timezones.assetHash';

interface TimezoneRow {
  tzid: string;
  geometry_type: 'Polygon' | 'MultiPolygon';
  geometry_json: string;
}

let areasPromise: Promise<TimezoneArea[]> | undefined;
let dbPromise: Promise<SQLite.SQLiteDatabase> | undefined;

async function openTimezoneDb(): Promise<SQLite.SQLiteDatabase> {
  const asset = Asset.fromModule(TIMEZONES_ASSET);
  const previous = await Storage.getItem(HASH_KEY);
  const changed = !asset.hash || previous !== asset.hash;
  await SQLite.importDatabaseFromAssetAsync(DB_NAME, { assetId: TIMEZONES_ASSET, forceOverwrite: changed });
  if (asset.hash) await Storage.setItem(HASH_KEY, asset.hash);
  return SQLite.openDatabaseAsync(DB_NAME);
}

function getTimezoneDb(): Promise<SQLite.SQLiteDatabase> {
  dbPromise ??= openTimezoneDb().catch((error: unknown) => {
    dbPromise = undefined;
    throw error;
  });
  return dbPromise;
}

/** Load the simplified IANA timezone geometry set once for offline lookups. */
export function getTimezoneAreas(): Promise<TimezoneArea[]> {
  areasPromise ??= loadTimezoneAreas().catch((error: unknown) => {
    areasPromise = undefined;
    throw error;
  });
  return areasPromise;
}

async function loadTimezoneAreas(): Promise<TimezoneArea[]> {
  const db = await getTimezoneDb();
  const rows = await db.getAllAsync<TimezoneRow>(
    `SELECT tzid, geometry_type, geometry_json
       FROM timezones
      ORDER BY tzid COLLATE NOCASE`,
  );

  return rows.map((row) => {
    const geometry = JSON.parse(row.geometry_json) as TimezoneArea['geometry'];
    if (geometry.type !== row.geometry_type) {
      throw new Error(`Timezone ${row.tzid} has mismatched geometry type`);
    }
    return { tzid: row.tzid, geometry };
  });
}

const DEFAULT_MAX_POINTS_PER_TRACK = 1_024;
const MAX_POINTS_PER_TRACK = 4_096;
const MAX_CONCURRENT_TRACK_READS = 4;

/**
 * Returns all timezone crossings for each recorded track. Missing timezones in an older
 * bundled places database produce empty results until the app data is refreshed.
 */
export async function timezonesForTracks(
  trackIds: readonly string[],
  maxPointsPerTrack = DEFAULT_MAX_POINTS_PER_TRACK,
): Promise<Map<string, TimezoneOnTrack[]>> {
  const ids = [...new Set(trackIds.map((id) => id.trim()).filter(Boolean))];
  const result = new Map<string, TimezoneOnTrack[]>(ids.map((id) => [id, []]));
  if (ids.length === 0) return result;

  const pointLimit = Number.isFinite(maxPointsPerTrack)
    ? Math.max(2, Math.min(MAX_POINTS_PER_TRACK, Math.floor(maxPointsPerTrack)))
    : DEFAULT_MAX_POINTS_PER_TRACK;

  let timezones: TimezoneArea[];
  try {
    timezones = await getTimezoneAreas();
  } catch (error) {
    if (isMissingTimezoneTable(error)) return result;
    throw error;
  }
  if (timezones.length === 0) return result;

  let nextIndex = 0;
  const workerCount = Math.min(MAX_CONCURRENT_TRACK_READS, ids.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIndex < ids.length) {
        const index = nextIndex;
        nextIndex += 1;
        const id = ids[index]!;
        const points = await loadPointsDecimated(id, pointLimit);
        result.set(id, timezonesAlongTrack(points, timezones));
      }
    }),
  );

  return result;
}

function isMissingTimezoneTable(error: unknown): boolean {
  return error instanceof Error && /no such table:\s*['"`]?timezones\b/i.test(error.message);
}
