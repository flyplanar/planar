/**
 * Builds apps/mobile/assets/data/airports.db from OurAirports (public domain):
 * airports with scheduled service or large/medium size, plus their runway thresholds.
 *
 *   node tools/data/build-airports.ts
 */
import { mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parseCsv } from './csv.ts';

const BASE = 'https://davidmegginson.github.io/ourairports-data';
const OUT = resolve(import.meta.dirname, '../../apps/mobile/assets/data/airports.db');
export const AIRPORTS_SCHEMA_VERSION = 1;

async function fetchCsv(name: string): Promise<Record<string, string>[]> {
  const res = await fetch(`${BASE}/${name}`, { headers: { 'User-Agent': 'planar-data-build' } });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return parseCsv(await res.text());
}

const num = (s: string | undefined): number | null => {
  if (s === undefined || s.trim() === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const str = (s: string | undefined): string | null => (s && s.trim() ? s.trim() : null);

/**
 * OurAirports surfaces are free text ("ASP", "asphalt", "CON", "PEM", "grass", "GVL"…).
 * Unknown surfaces count as paved so that no runway of a large airport disappears.
 */
export function isPaved(surface: string | undefined): boolean {
  const s = (surface ?? '').trim().toLowerCase();
  if (!s || s === 'unk') return true;
  return /^(asp|bit|con|pem|per|pav|com|mac|tar|tarmac|cement|bitum)/.test(s);
}

const [airports, runways] = await Promise.all([fetchCsv('airports.csv'), fetchCsv('runways.csv')]);

const kept = airports.filter(
  (a) =>
    a.type !== 'closed' &&
    (a.scheduled_service === 'yes' || a.type === 'large_airport' || a.type === 'medium_airport') &&
    num(a.latitude_deg) !== null &&
    num(a.longitude_deg) !== null,
);
const keptIds = new Set(kept.map((a) => a.id));

mkdirSync(dirname(OUT), { recursive: true });
rmSync(OUT, { force: true });
const db = new DatabaseSync(OUT);
db.exec(`
  PRAGMA journal_mode = DELETE;
  PRAGMA user_version = ${AIRPORTS_SCHEMA_VERSION};
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE airports (
    id INTEGER PRIMARY KEY,
    ident TEXT NOT NULL,
    icao TEXT,
    iata TEXT,
    name TEXT NOT NULL,
    city TEXT,
    country TEXT NOT NULL,
    region TEXT,
    type TEXT NOT NULL,
    scheduled INTEGER NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    elevation_ft INTEGER
  );
  CREATE INDEX airports_iata ON airports(iata);
  CREATE INDEX airports_icao ON airports(icao);
  CREATE TABLE runways (
    id INTEGER PRIMARY KEY,
    airport_id INTEGER NOT NULL REFERENCES airports(id),
    le_ident TEXT,
    he_ident TEXT,
    length_ft INTEGER,
    width_ft INTEGER,
    surface TEXT,
    paved INTEGER NOT NULL,
    lighted INTEGER NOT NULL,
    le_lat REAL NOT NULL,
    le_lon REAL NOT NULL,
    he_lat REAL NOT NULL,
    he_lon REAL NOT NULL
  );
  CREATE INDEX runways_airport ON runways(airport_id);
  CREATE VIRTUAL TABLE airports_fts USING fts5(
    iata, icao, name, city, content='airports', content_rowid='id', tokenize='unicode61 remove_diacritics 2'
  );
`);

const insA = db.prepare(
  `INSERT INTO airports (id, ident, icao, iata, name, city, country, region, type, scheduled, lat, lon, elevation_ft)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
);
const insR = db.prepare(
  `INSERT INTO runways (id, airport_id, le_ident, he_ident, length_ft, width_ft, surface, paved, lighted, le_lat, le_lon, he_lat, he_lon)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
);

db.exec('BEGIN');
for (const a of kept) {
  insA.run(
    Number(a.id),
    a.ident!,
    str(a.icao_code) ?? (/^[A-Z]{4}$/.test(a.ident ?? '') ? a.ident! : null),
    str(a.iata_code),
    a.name!,
    str(a.municipality),
    a.iso_country!,
    str(a.iso_region),
    a.type!,
    a.scheduled_service === 'yes' ? 1 : 0,
    num(a.latitude_deg)!,
    num(a.longitude_deg)!,
    num(a.elevation_ft),
  );
}
let runwayCount = 0;
for (const r of runways) {
  if (!keptIds.has(r.airport_ref ?? '') || r.closed === '1') continue;
  const coords = [r.le_latitude_deg, r.le_longitude_deg, r.he_latitude_deg, r.he_longitude_deg].map(num);
  if (coords.some((c) => c === null)) continue;
  insR.run(
    Number(r.id),
    Number(r.airport_ref),
    str(r.le_ident),
    str(r.he_ident),
    num(r.length_ft),
    num(r.width_ft),
    str(r.surface),
    isPaved(r.surface) ? 1 : 0,
    r.lighted === '1' ? 1 : 0,
    ...(coords as number[]),
  );
  runwayCount++;
}
db.exec(`INSERT INTO airports_fts(airports_fts) VALUES ('rebuild')`);
const meta = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)');
meta.run('source', 'OurAirports (public domain) — https://ourairports.com/data/');
meta.run('generated_at', new Date().toISOString());
db.exec('COMMIT');
db.exec('VACUUM');
db.close();

console.log(
  `airports.db: ${kept.length} airports, ${runwayCount} runways, ${(statSync(OUT).size / 1e6).toFixed(2)} MB → ${OUT}`,
);
