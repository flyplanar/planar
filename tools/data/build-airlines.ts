/**
 * Builds apps/mobile/assets/data/airlines.db from Soaring Symbols v0.6.6 and active Wikidata airlines.
 * Soaring Symbols is an exact dev dependency; logos are rasterized from its local package SVGs.
 * Wikidata is queried only during this build. The mobile app uses only the generated SQLite file.
 *
 *   node tools/data/build-airlines.ts
 */
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { Resvg } from '@resvg/resvg-js';
import {
  ambiguousActiveIataCodes,
  applyBrands,
  mergeAirlines,
  parseAirlineBrands,
  parseSoaringAirlines,
  parseWikidataAirlines,
  primaryIcaoByIata,
} from './airline-data.ts';
import type { AirlineRecord, WikidataSparqlResponse } from './airline-data.ts';

const SOARING_VERSION = '0.6.6';
const SOARING_PACKAGE = resolve(dirname(fileURLToPath(import.meta.resolve('soaring-symbols'))), '..');
const SOARING_DIST = resolve(SOARING_PACKAGE, 'dist');
const SOARING_URL = `https://github.com/soaring-symbols/soaring-symbols/tree/v${SOARING_VERSION}`;
const WIKIDATA_ENDPOINT = 'https://query.wikidata.org/sparql';
const OUT = resolve(import.meta.dirname, '../../apps/mobile/assets/data/airlines.db');
const EXCLUDE_FILE = resolve(import.meta.dirname, 'airline-logos-exclude.json');
const BRANDS_FILE = resolve(import.meta.dirname, 'airline-brands.json');
const LOGO_SIZE = 96;
export const AIRLINES_SCHEMA_VERSION = 2;

const WIKIDATA_QUERY = `
SELECT ?iata ?icao ?airlineLabel WHERE {
  ?airline wdt:P229 ?iata;
           wdt:P230 ?icao.
  FILTER NOT EXISTS { ?airline wdt:P576 ?dissolved. }
  FILTER(REGEX(STR(?iata), "^[A-Z0-9]{2}$", "i"))
  FILTER(REGEX(STR(?icao), "^[A-Z0-9]{3}$", "i"))
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
`;

interface BuildAirline extends AirlineRecord {
  logo: Buffer | null;
}

function readExcludedCodes(): Set<string> {
  const parsed: unknown = JSON.parse(readFileSync(EXCLUDE_FILE, 'utf8'));
  if (!Array.isArray(parsed) || parsed.some((value) => typeof value !== 'string' || !/^[A-Z0-9]{3}$/.test(value))) {
    throw new Error(`${EXCLUDE_FILE}: expected a JSON array of 3-character ICAO codes`);
  }
  return new Set(parsed as string[]);
}

async function fetchWikidata(): Promise<WikidataSparqlResponse> {
  const url = new URL(WIKIDATA_ENDPOINT);
  url.searchParams.set('query', WIKIDATA_QUERY);
  url.searchParams.set('format', 'json');
  const response = await fetch(url, {
    headers: {
      Accept: 'application/sparql-results+json',
      'User-Agent': 'PlanarOfflineAirlineData/1.0 (build-time data refresh)',
    },
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new Error(`Wikidata SPARQL: HTTP ${response.status}`);
  return (await response.json()) as WikidataSparqlResponse;
}

async function loadLogo(airline: AirlineRecord, excluded: ReadonlySet<string>): Promise<Buffer | null> {
  // Excluding a brand also removes its mark from its subsidiaries.
  if (!airline.slug || excluded.has(airline.icao) || excluded.has(brands[airline.icao] ?? '')) return null;
  const svgPath = resolve(SOARING_DIST, 'airlines', airline.slug, 'icon.svg');
  if (!existsSync(svgPath)) return null;
  const svg = readFileSync(svgPath, 'utf8');
  const rendered = new Resvg(svg, { fitTo: { mode: 'width', value: LOGO_SIZE } }).render();
  if (rendered.width !== LOGO_SIZE || rendered.height !== LOGO_SIZE) {
    throw new Error(`${airline.icao} (${airline.name}): icon.svg is not square (${rendered.width}×${rendered.height})`);
  }
  return Buffer.from(rendered.asPng());
}

async function mapWithConcurrency<T, R>(values: readonly T[], limit: number, mapper: (value: T) => Promise<R>): Promise<R[]> {
  const result = new Array<R>(values.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, values.length) }, async () => {
      while (true) {
        const index = next++;
        if (index >= values.length) return;
        result[index] = await mapper(values[index]!);
      }
    }),
  );
  return result;
}

const rawSoaring = JSON.parse(readFileSync(resolve(SOARING_DIST, 'airlines.json'), 'utf8')) as unknown;
const soaring = parseSoaringAirlines(rawSoaring);
const wikidata = parseWikidataAirlines(await fetchWikidata());
const brands = parseAirlineBrands(JSON.parse(readFileSync(BRANDS_FILE, 'utf8')));
const merged = applyBrands(mergeAirlines(soaring, wikidata), brands);
const primaryByIata = primaryIcaoByIata(merged, brands);
const excluded = readExcludedCodes();
const logos = await mapWithConcurrency(merged, 8, (airline) => loadLogo(airline, excluded));
const airlines: BuildAirline[] = merged.map((airline, index) => ({ ...airline, logo: logos[index]! }));

mkdirSync(dirname(OUT), { recursive: true });
rmSync(OUT, { force: true });
const db = new DatabaseSync(OUT);
db.exec(`
  PRAGMA journal_mode = DELETE;
  PRAGMA user_version = ${AIRLINES_SCHEMA_VERSION};
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE airlines (
    id INTEGER PRIMARY KEY,
    icao TEXT NOT NULL,
    iata TEXT,
    name TEXT NOT NULL,
    color TEXT,
    logo BLOB,
    attribution TEXT,
    active INTEGER NOT NULL,
    preferred INTEGER NOT NULL,
    brand TEXT,               -- ICAO of the brand a subsidiary flies under
    iata_primary INTEGER NOT NULL -- 1 when this airline is the one meant by its IATA code
  );
  CREATE INDEX airlines_icao ON airlines(icao);
  CREATE INDEX airlines_iata ON airlines(iata);
  CREATE INDEX airlines_active_iata ON airlines(iata) WHERE active = 1;
`);
const insert = db.prepare(
  `INSERT INTO airlines (icao, iata, name, color, logo, attribution, active, preferred, brand, iata_primary)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
);
const meta = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)');

db.exec('BEGIN');
for (const airline of airlines) {
  insert.run(
    airline.icao,
    airline.iata,
    airline.name,
    airline.color,
    airline.logo,
    airline.attribution,
    airline.active ? 1 : 0,
    airline.preferred ? 1 : 0,
    brands[airline.icao] ?? null,
    airline.active && airline.iata && primaryByIata.get(airline.iata) === airline.icao ? 1 : 0,
  );
}
const ambiguousIata = ambiguousActiveIataCodes(airlines);
meta.run('schema_version', String(AIRLINES_SCHEMA_VERSION));
meta.run('source_soaring_symbols', `Soaring Symbols v${SOARING_VERSION} (MIT) — ${SOARING_URL}`);
meta.run('source_wikidata', `Wikidata SPARQL (CC0) — ${WIKIDATA_ENDPOINT}; query excludes P576 (dissolution date)`);
meta.run('generated_at', new Date().toISOString());
meta.run('logo_size', `${LOGO_SIZE}x${LOGO_SIZE} PNG`);
meta.run('ambiguous_active_iata_codes', JSON.stringify([...ambiguousIata].sort()));
db.exec('COMMIT');
db.exec('VACUUM');
db.close();

const logoCount = airlines.filter((airline) => airline.logo !== null).length;
console.log(
  `airlines.db: ${airlines.length} companies, ${logoCount} logos (${(statSync(OUT).size / 1e6).toFixed(2)} MB) → ${OUT}`,
);

