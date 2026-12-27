/**
 * Read-only airline data shipped with the app (built by tools/data/build-airlines.ts).
 * The small lookup cache keeps repeated render-time display formatting off SQLite.
 */
import { Asset } from 'expo-asset';
import * as SQLite from 'expo-sqlite';
import { Storage } from 'expo-sqlite/kv-store';

const AIRLINES_ASSET: number = require('../../assets/data/airlines.db');
const DB_NAME = 'airlines.db';
const HASH_KEY = 'airlines.assetHash';

export interface AirlineRow {
  icao: string;
  iata: string | null;
  name: string;
  color: string | null;
  logo: Uint8Array | null;
  attribution: string | null;
  /** ICAO of the brand a subsidiary flies under (easyJet Europe → easyJet). */
  brand: string | null;
}

export interface FlightNumberParts {
  carrier: string | null | undefined;
  number: string | null | undefined;
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | undefined;
const airlineCache = new Map<string, AirlineRow | null>();
const pendingLookups = new Map<string, Promise<AirlineRow | null>>();
let attributionsPromise: Promise<string[]> | undefined;

/** Drop user/session-derived lookup results before a full local data reset. */
export function clearAirlineMemoryCache(): void {
  airlineCache.clear();
  pendingLookups.clear();
  attributionsPromise = undefined;
}

async function openAirlinesDb(): Promise<SQLite.SQLiteDatabase> {
  const asset = Asset.fromModule(AIRLINES_ASSET);
  const previous = await Storage.getItem(HASH_KEY);
  const changed = !asset.hash || previous !== asset.hash;
  await SQLite.importDatabaseFromAssetAsync(DB_NAME, { assetId: AIRLINES_ASSET, forceOverwrite: changed });
  // Several databases open at once, and the store may be busy: at worst, the copy is made again next time.
  if (changed && asset.hash) await Storage.setItem(HASH_KEY, asset.hash).catch(() => undefined);
  return SQLite.openDatabaseAsync(DB_NAME);
}

function getAirlinesDb(): Promise<SQLite.SQLiteDatabase> {
  dbPromise ??= openAirlinesDb().catch((e: unknown) => {
    dbPromise = undefined; // allow a retry
    throw e;
  });
  return dbPromise;
}

/** Look up a two-character IATA code or a three-letter ICAO code. */
export async function airlineByCode(code: string): Promise<AirlineRow | null> {
  const normalized = code.trim().toUpperCase();
  if (!/^(?:[A-Z0-9]{2}|[A-Z]{3})$/.test(normalized)) return null;
  if (airlineCache.has(normalized)) return airlineCache.get(normalized) ?? null;
  const pending = pendingLookups.get(normalized);
  if (pending) return pending;

  const lookup = (async () => {
    const db = await getAirlinesDb();
    let result: AirlineRow | null = null;
    if (normalized.length === 2) {
      // An IATA code can be shared with a freight or regional arm: the build marks the airline it means.
      result = await db.getFirstAsync<AirlineRow>(
        `SELECT icao, iata, name, color, logo, attribution, brand FROM airlines
          WHERE iata = ?1 AND iata_primary = 1
          ORDER BY preferred DESC, (logo IS NOT NULL) DESC, length(name) LIMIT 1`,
        [normalized],
      );
    } else {
      // Prefer active ICAO records. If the airline is defunct, keep old saved flights readable.
      let rows = await db.getAllAsync<AirlineRow>(
        `SELECT icao, iata, name, color, logo, attribution, brand FROM airlines
          WHERE icao = ?1 AND active = 1
          ORDER BY preferred DESC, name ASC, (logo IS NOT NULL) DESC`,
        [normalized],
      );
      if (!rows.length) {
        rows = await db.getAllAsync<AirlineRow>(
          `SELECT icao, iata, name, color, logo, attribution, brand FROM airlines
            WHERE icao = ?1 AND active = 0
            ORDER BY preferred DESC, name ASC, (logo IS NOT NULL) DESC`,
          [normalized],
        );
      }
      const iatas = new Set(rows.flatMap((row) => (row.iata ? [row.iata] : [])));
      if (iatas.size <= 1) {
        const onlyIata = iatas.values().next().value as string | undefined;
        result = (onlyIata ? rows.find((row) => row.iata === onlyIata) : rows[0]) ?? null;
      }
    }
    airlineCache.set(normalized, result);
    return result;
  })();
  pendingLookups.set(normalized, lookup);
  try {
    return await lookup;
  } finally {
    pendingLookups.delete(normalized);
  }
}

/** Name of the brand behind a carrier code: easyJet for easyJet Europe. Null for an unknown code. */
export async function airlineBrandName(code: string | null): Promise<string | null> {
  const airline = code ? await airlineByCode(code) : null;
  const brand = airline?.brand ? await airlineByCode(airline.brand) : null;
  return (brand ?? airline)?.name ?? null;
}

/**
 * Display the stored carrier in IATA form when its ICAO code has an unambiguous IATA mapping.
 * Flight records remain stored with their original carrier code.
 */
export async function displayFlightNumber(flight: FlightNumberParts): Promise<string | null> {
  const number = flight.number?.trim();
  const carrier = flight.carrier?.trim().toUpperCase();
  if (!number) return null;
  if (!carrier) return number;

  const airline = await airlineByCode(carrier);
  const displayCarrier = carrier.length === 3 && airline?.iata ? airline.iata : carrier;
  return `${displayCarrier} ${number}`;
}

/** Distinct publisher-provided CC BY attributions for the bundled logos. */
export function airlineAttributions(): Promise<string[]> {
  attributionsPromise ??= (async () => {
    const db = await getAirlinesDb();
    const rows = await db.getAllAsync<{ attribution: string }>(
      `SELECT DISTINCT attribution FROM airlines
        WHERE attribution IS NOT NULL AND trim(attribution) <> ''
        ORDER BY attribution`,
    );
    return rows.map((row) => row.attribution);
  })().catch((error: unknown) => {
    attributionsPromise = undefined;
    throw error;
  });
  return attributionsPromise;
}
