/**
 * Read-only airports database shipped with the app (built by tools/data/build-airports.ts).
 * Copied into the app's SQLite directory on first launch and again whenever the bundled
 * asset changes (asset hash comparison).
 */
import { distinctiveAirportWords, matchAirportName } from '@planar/shared';
import { Asset } from 'expo-asset';
import * as SQLite from 'expo-sqlite';
import { Storage } from 'expo-sqlite/kv-store';

const AIRPORTS_ASSET: number = require('../../assets/data/airports.db');
const DB_NAME = 'airports.db';
const HASH_KEY = 'airports.assetHash';

export interface AirportRow {
  id: number;
  ident: string;
  icao: string | null;
  iata: string | null;
  name: string;
  city: string | null;
  country: string;
  type: string;
  lat: number;
  lon: number;
  elevation_ft: number | null;
  runway_count: number;
}

export interface RunwayRow {
  id: number;
  airport_id: number;
  le_ident: string | null;
  he_ident: string | null;
  width_ft: number | null;
  surface: string | null;
  le_lat: number;
  le_lon: number;
  he_lat: number;
  he_lon: number;
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | undefined;

async function openAirportsDb(): Promise<SQLite.SQLiteDatabase> {
  const asset = Asset.fromModule(AIRPORTS_ASSET);
  const previous = await Storage.getItem(HASH_KEY);
  const changed = !asset.hash || previous !== asset.hash;
  await SQLite.importDatabaseFromAssetAsync(DB_NAME, { assetId: AIRPORTS_ASSET, forceOverwrite: changed });
  // Several databases open at once, and the store may be busy: at worst, the copy is made again next time.
  if (changed && asset.hash) await Storage.setItem(HASH_KEY, asset.hash).catch(() => undefined);
  return SQLite.openDatabaseAsync(DB_NAME);
}

export function getAirportsDb(): Promise<SQLite.SQLiteDatabase> {
  dbPromise ??= openAirportsDb().catch((e: unknown) => {
    dbPromise = undefined; // allow a retry
    throw e;
  });
  return dbPromise;
}

/** Turn free text into an FTS5 prefix query: `ni co` → `"ni"* "co"*`. */
export function toFtsQuery(input: string): string | null {
  const tokens = input
    .normalize('NFKC')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .slice(0, 6);
  return tokens.length ? tokens.map((tok) => `"${tok.replaceAll('"', '')}"*`).join(' ') : null;
}

const AIRPORT_COLUMNS = `a.id, a.ident, a.icao, a.iata, a.name, a.city, a.country, a.type, a.lat, a.lon, a.elevation_ft,
  (SELECT COUNT(*) FROM runways r WHERE r.airport_id = a.id) AS runway_count`;

export async function searchAirports(input: string, limit = 20): Promise<AirportRow[]> {
  const db = await getAirportsDb();
  const code = input.trim().toUpperCase();
  const fts = toFtsQuery(input);
  if (!fts) return [];
  // Exact IATA/ICAO codes first, then airports whose city or name starts with the text typed
  // ("Lond" → London before East London), then the other full-text matches by size.
  const prefix = `${input.trim().replace(/[%_\\]/g, '')}%`;
  return db.getAllAsync<AirportRow>(
    `SELECT ${AIRPORT_COLUMNS}
       FROM airports a
      WHERE a.iata = ?1 OR a.icao = ?1 OR a.id IN (SELECT rowid FROM airports_fts WHERE airports_fts MATCH ?2)
      ORDER BY (a.iata = ?1 OR a.icao = ?1) DESC,
               (a.city LIKE ?4 OR a.name LIKE ?4) DESC,
               CASE a.type WHEN 'large_airport' THEN 0 WHEN 'medium_airport' THEN 1 ELSE 2 END,
               a.scheduled DESC, a.name
      LIMIT ?3`,
    [code, fts, limit, prefix],
  );
}

/** Airport by exact ICAO, OurAirports ident or IATA code, or null. */
export async function getAirportByCode(code: string): Promise<AirportRow | null> {
  const db = await getAirportsDb();
  const c = code.trim().toUpperCase();
  return db.getFirstAsync<AirportRow>(
    `SELECT ${AIRPORT_COLUMNS} FROM airports a
      WHERE a.icao = ?1 OR a.ident = ?1 OR a.iata = ?1
      ORDER BY (a.icao = ?1) DESC, (a.ident = ?1) DESC LIMIT 1`,
    [c],
  );
}

/** Airport from the name written in an export ("Geneva Intl."), or null when several can match. */
export async function getAirportByName(name: string): Promise<AirportRow | null> {
  const words = distinctiveAirportWords(name).slice(0, 6);
  if (!words.length) return null;
  const db = await getAirportsDb();
  const candidates = await db.getAllAsync<AirportRow & { scheduled: number }>(
    `SELECT ${AIRPORT_COLUMNS}, a.scheduled
       FROM airports a
      WHERE a.id IN (SELECT rowid FROM airports_fts WHERE airports_fts MATCH ?)`,
    [words.map((word) => `"${word}"`).join(' ')],
  );
  return matchAirportName(name, candidates.map((airport) => ({ ...airport, scheduled: airport.scheduled === 1 })));
}

/** Airport by IATA code, preferring the busiest when a code is shared (closed or heliports). */
export async function getAirportByIata(iata: string): Promise<AirportRow | null> {
  const db = await getAirportsDb();
  return db.getFirstAsync<AirportRow>(
    `SELECT ${AIRPORT_COLUMNS} FROM airports a WHERE a.iata = ?
      ORDER BY a.scheduled DESC, CASE a.type WHEN 'large_airport' THEN 0 WHEN 'medium_airport' THEN 1 ELSE 2 END
      LIMIT 1`,
    [iata.trim().toUpperCase()],
  );
}

export async function getAirportStats(): Promise<{ airports: number; runways: number }> {
  const db = await getAirportsDb();
  const row = await db.getFirstAsync<{ airports: number; runways: number }>(
    'SELECT (SELECT COUNT(*) FROM airports) AS airports, (SELECT COUNT(*) FROM runways) AS runways',
  );
  return row ?? { airports: 0, runways: 0 };
}

/** Hard-surface runways only: grass strips at big airports would clutter the map. */
export async function getPavedRunways(): Promise<RunwayRow[]> {
  const db = await getAirportsDb();
  return db.getAllAsync<RunwayRow>(
    `SELECT id, airport_id, le_ident, he_ident, width_ft, surface, le_lat, le_lon, he_lat, he_lon
       FROM runways WHERE paved = 1`,
  );
}

/** Large and medium airports around a point, closest first. `reach` is in degrees of latitude. */
export async function getAirportsAround(at: { lat: number; lon: number }, reach: number, limit: number): Promise<{ ident: string; lat: number; lon: number }[]> {
  const db = await getAirportsDb();
  const shrink = Math.max(0.1, Math.cos((at.lat * Math.PI) / 180));
  return db.getAllAsync(
    `SELECT ident, lat, lon FROM airports
      WHERE type IN ('large_airport', 'medium_airport') AND lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?
      ORDER BY (lat - ?) * (lat - ?) + (lon - ?) * (lon - ?) * ? LIMIT ?`,
    [at.lat - reach, at.lat + reach, at.lon - reach / shrink, at.lon + reach / shrink, at.lat, at.lat, at.lon, at.lon, shrink * shrink, limit],
  );
}
