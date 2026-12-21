/**
 * Builds the compact, offline places database used by the flight map from Natural Earth and
 * GeoNames. Sources are downloaded only by this monthly data job; the phone reads the bundled
 * SQLite file and never calls either source while offline.
 *
 *   node tools/data/build-pois.ts
 */
import { mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { strFromU8, unzipSync } from 'fflate';
import { USER_AGENT } from './protomaps.ts';

const NATURAL_EARTH_VERSION = 'v5.1.2';
const NATURAL_EARTH_URL =
  `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${NATURAL_EARTH_VERSION}/geojson/ne_10m_populated_places_simple.geojson`;
const NATURAL_EARTH_LAKES_URL =
  `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${NATURAL_EARTH_VERSION}/geojson/ne_10m_lakes.geojson`;
const NATURAL_EARTH_ELEVATION_URL =
  `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${NATURAL_EARTH_VERSION}/geojson/ne_10m_geography_regions_elevation_points.geojson`;
const NATURAL_EARTH_COUNTRIES_URL =
  `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${NATURAL_EARTH_VERSION}/geojson/ne_110m_admin_0_countries.geojson`;
const GEONAMES_URL = 'https://download.geonames.org/export/dump/cities15000.zip';
const OUT = resolve(import.meta.dirname, '../../apps/mobile/assets/data/pois.db');

interface NaturalEarthFeature {
  id?: string | number;
  properties?: Record<string, unknown>;
  geometry?: { type?: string; coordinates?: unknown };
}

interface NaturalEarthGeoJson {
  features?: NaturalEarthFeature[];
}

interface LonLat {
  lon: number;
  lat: number;
}

interface PlaceInput {
  id: string;
  source: 'natural-earth' | 'geonames';
  name: string;
  asciiName: string;
  countryCode: string | null;
  featureCode: string;
  population: number | null;
  rank: number | null;
  lat: number;
  lon: number;
}

type CountryPosition = [number, number];
type CountryRing = CountryPosition[];
type CountryPolygonCoordinates = CountryRing[];
type CountryMultiPolygonCoordinates = CountryPolygonCoordinates[];

interface CountryGeometry {
  type: 'Polygon' | 'MultiPolygon';
  coordinates: CountryPolygonCoordinates | CountryMultiPolygonCoordinates;
}

interface CountryInput {
  id: string;
  isoA3: string | null;
  adm0A3: string;
  name: string;
  geometry: CountryGeometry;
}

function numeric(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function string(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

async function download(url: string): Promise<Uint8Array> {
  const response = await fetch(url, { headers: USER_AGENT });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

async function naturalEarthGeoJson(url: string, label: string): Promise<NaturalEarthFeature[]> {
  const body = await download(url);
  const geojson = JSON.parse(new TextDecoder().decode(body)) as NaturalEarthGeoJson;
  if (!Array.isArray(geojson.features)) throw new Error(`Natural Earth ${label} file has no feature list`);
  return geojson.features;
}

async function naturalEarthPlaces(): Promise<PlaceInput[]> {
  const features = await naturalEarthGeoJson(NATURAL_EARTH_URL, 'populated places');

  const places: PlaceInput[] = [];
  for (const [index, feature] of features.entries()) {
    if (feature.geometry?.type !== 'Point' || !Array.isArray(feature.geometry.coordinates)) continue;
    const [lonValue, latValue] = feature.geometry.coordinates;
    const lon = numeric(lonValue);
    const lat = numeric(latValue);
    const props = feature.properties ?? {};
    const name = string(props.name) ?? string(props.nameascii);
    if (lon === null || lat === null || !name || Math.abs(lon) > 180 || Math.abs(lat) > 90) continue;
    places.push({
      id: String(feature.id ?? props.ne_id ?? index),
      source: 'natural-earth',
      name,
      asciiName: string(props.nameascii) ?? name,
      countryCode: string(props.iso_a2) ?? string(props.adm0_a3),
      featureCode: string(props.featureclass) ?? 'populated-place',
      population: numeric(props.pop_max),
      rank: numeric(props.scalerank),
      lat,
      lon,
    });
  }
  if (places.length < 1_000) throw new Error(`Natural Earth file returned only ${places.length} populated places`);
  return places;
}

/** Use a label point inside the largest lake polygon; Natural Earth ships lakes as polygons. */
async function naturalEarthLakes(): Promise<PlaceInput[]> {
  const features = await naturalEarthGeoJson(NATURAL_EARTH_LAKES_URL, 'lakes');
  const places: PlaceInput[] = [];

  for (const [index, feature] of features.entries()) {
    const props = feature.properties ?? {};
    const name = string(props.name) ?? string(props.nameascii);
    if (!name) continue;

    const polygons = polygonRings(feature.geometry);
    let largest: { outer: LonLat[]; holes: LonLat[][]; area: number } | null = null;
    for (const rings of polygons) {
      const outer = rings[0];
      if (!outer || outer.length < 3) continue;
      const outerCenterLon = outer.reduce((sum, point) => sum + point.lon, 0) / outer.length;
      const holes = rings.slice(1).filter((ring) => ring.length >= 3).map((ring) => alignRing(ring, outerCenterLon));
      const area = Math.abs(ringArea(outer)) - holes.reduce((sum, hole) => sum + Math.abs(ringArea(hole)), 0);
      if (!Number.isFinite(area) || area <= 0) continue;
      if (!largest || area > largest.area) largest = { outer, holes, area };
    }
    if (!largest) continue;

    const center = ringCentroid(largest.outer);
    const point = pointInRing(center, largest.outer) && !largest.holes.some((hole) => pointInRing(center, hole))
      ? center
      : interiorFallback(largest.outer, largest.holes);
    if (!point) continue;
    places.push({
      id: `lake:${String(feature.id ?? props.ne_id ?? index)}`,
      source: 'natural-earth',
      name,
      asciiName: string(props.nameascii) ?? name,
      countryCode: string(props.iso_a2) ?? string(props.adm0_a3),
      featureCode: 'lake',
      population: null,
      rank: numeric(props.scalerank),
      lat: point.lat,
      lon: normalizeLongitude(point.lon),
    });
  }

  if (places.length < 100) throw new Error(`Natural Earth file returned only ${places.length} named lakes`);
  return places;
}

async function naturalEarthElevationPoints(): Promise<PlaceInput[]> {
  const features = await naturalEarthGeoJson(NATURAL_EARTH_ELEVATION_URL, 'elevation points');
  const places: PlaceInput[] = [];

  for (const [index, feature] of features.entries()) {
    if (feature.geometry?.type !== 'Point' || !Array.isArray(feature.geometry.coordinates)) continue;
    const [lonValue, latValue] = feature.geometry.coordinates;
    const lon = numeric(lonValue);
    const lat = numeric(latValue);
    const props = feature.properties ?? {};
    const name = string(props.name) ?? string(props.nameascii);
    const featureClass = string(props.featurecla);
    const elevationM = numeric(props.elevation);
    if (
      lon === null || lat === null || !name || elevationM === null ||
      Math.abs(lon) > 180 || Math.abs(lat) > 90 || !featureClass
    ) continue;
    places.push({
      id: `elevation:${String(feature.id ?? props.ne_id ?? index)}`,
      source: 'natural-earth',
      name,
      asciiName: string(props.nameascii) ?? name,
      countryCode: string(props.nation1) ?? string(props.iso_a2),
      featureCode: featureClass.toLowerCase(),
      // The app's bounded lookup sorts by this field; use height as an internal relevance score
      // so named peaks do not all disappear behind high-population places in dense regions.
      population: Math.max(0, Math.round(elevationM)),
      rank: numeric(props.scalerank),
      lat,
      lon,
    });
  }

  if (places.length < 100) throw new Error(`Natural Earth file returned only ${places.length} named elevation points`);
  return places;
}

async function naturalEarthCountries(): Promise<CountryInput[]> {
  const features = await naturalEarthGeoJson(NATURAL_EARTH_COUNTRIES_URL, 'admin-0 countries');
  const countries: CountryInput[] = [];
  const ids = new Set<string>();

  for (const [index, feature] of features.entries()) {
    const props = feature.properties ?? {};
    const isoA3 = countryCode(props.ISO_A3);
    const adm0A3 = countryCode(props.ADM0_A3) ?? countryCode(props.ADM0_A3_US) ?? countryCode(feature.id);
    const id = isoA3 ?? adm0A3;
    const name = string(props.NAME_EN) ?? string(props.ADMIN) ?? string(props.NAME);
    const geometry = countryGeometry(feature.geometry);
    if (!id || !adm0A3 || !name || !geometry) continue;

    // Keep an ISO code when valid, and fall back to Natural Earth's stable ADM0 code for entities
    // (for example, some disputed or dependent units) whose ISO_A3 property is -99.
    const stableId = ids.has(id) && !ids.has(adm0A3) ? adm0A3 : id;
    if (ids.has(stableId)) continue;
    ids.add(stableId);
    countries.push({ id: stableId, isoA3, adm0A3, name, geometry });
  }

  // Natural Earth 1:110m has 177 country features. A lower threshold leaves room for source
  // changes while catching truncated or unexpectedly filtered files.
  if (countries.length < 150) throw new Error(`Natural Earth file returned only ${countries.length} valid countries`);
  return countries;
}

function countryCode(value: unknown): string | null {
  const code = string(value)?.trim().toUpperCase();
  return code && code !== '-99' ? code : null;
}

function countryGeometry(geometry: NaturalEarthFeature['geometry']): CountryGeometry | null {
  if (!geometry || !Array.isArray(geometry.coordinates)) return null;
  if (geometry.type === 'Polygon') {
    const rings = countryPolygonCoordinates(geometry.coordinates);
    return rings ? { type: 'Polygon', coordinates: rings } : null;
  }
  if (geometry.type === 'MultiPolygon') {
    const polygons: CountryMultiPolygonCoordinates = [];
    for (const value of geometry.coordinates) {
      if (!Array.isArray(value)) return null;
      const rings = countryPolygonCoordinates(value);
      if (!rings) return null;
      polygons.push(rings);
    }
    return polygons.length ? { type: 'MultiPolygon', coordinates: polygons } : null;
  }
  return null;
}

function countryPolygonCoordinates(value: unknown): CountryPolygonCoordinates | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const rings: CountryPolygonCoordinates = [];
  for (const ringValue of value) {
    if (!Array.isArray(ringValue) || ringValue.length < 4) return null;
    const ring: CountryRing = [];
    for (const position of ringValue) {
      if (!Array.isArray(position) || position.length < 2) return null;
      const lon = numeric(position[0]);
      const lat = numeric(position[1]);
      if (lon === null || lat === null || Math.abs(lon) > 180 || Math.abs(lat) > 90) return null;
      ring.push([lon, lat]);
    }
    const first = ring[0]!;
    const last = ring[ring.length - 1]!;
    if (first[0] !== last[0] || first[1] !== last[1]) ring.push([first[0], first[1]]);
    if (ring.length < 4) return null;
    rings.push(ring);
  }
  return rings;
}

function parseRing(value: unknown): LonLat[] {
  if (!Array.isArray(value)) return [];
  const points: LonLat[] = [];
  for (const position of value) {
    if (!Array.isArray(position) || position.length < 2) continue;
    const lon = numeric(position[0]);
    const lat = numeric(position[1]);
    if (lon === null || lat === null || Math.abs(lon) > 180 || Math.abs(lat) > 90) continue;
    points.push({ lon, lat });
  }
  return unwrapRing(points);
}

function polygonRings(geometry: NaturalEarthFeature['geometry']): LonLat[][][] {
  if (!geometry || !Array.isArray(geometry.coordinates)) return [];
  if (geometry.type === 'Polygon') {
    const rings = (geometry.coordinates as unknown[]).map(parseRing).filter((ring) => ring.length >= 3);
    return rings.length ? [rings] : [];
  }
  if (geometry.type === 'MultiPolygon') {
    return (geometry.coordinates as unknown[])
      .filter(Array.isArray)
      .map((polygon) => (polygon as unknown[]).map(parseRing).filter((ring) => ring.length >= 3))
      .filter((rings) => rings.length > 0);
  }
  return [];
}

function unwrapRing(ring: readonly LonLat[]): LonLat[] {
  if (ring.length === 0) return [];
  const result = [ring[0]!];
  for (const point of ring.slice(1)) {
    const previousLon = result[result.length - 1]!.lon;
    let lon = point.lon;
    while (lon - previousLon > 180) lon -= 360;
    while (lon - previousLon < -180) lon += 360;
    result.push({ lon, lat: point.lat });
  }
  return result;
}

/** Shift a hole ring by a whole turn so antimeridian-crossing holes align with their outer ring. */
function alignRing(ring: readonly LonLat[], referenceLon: number): LonLat[] {
  if (ring.length === 0) return [];
  const centerLon = ring.reduce((sum, point) => sum + point.lon, 0) / ring.length;
  const offset = Math.round((referenceLon - centerLon) / 360) * 360;
  return offset === 0 ? [...ring] : ring.map((point) => ({ lon: point.lon + offset, lat: point.lat }));
}

function ringArea(ring: readonly LonLat[]): number {
  let twiceArea = 0;
  for (let index = 0; index < ring.length; index++) {
    const current = ring[index]!;
    const next = ring[(index + 1) % ring.length]!;
    twiceArea += current.lon * next.lat - next.lon * current.lat;
  }
  return twiceArea / 2;
}

function ringCentroid(ring: readonly LonLat[]): LonLat {
  let x = 0;
  let y = 0;
  let factorSum = 0;
  for (let index = 0; index < ring.length; index++) {
    const current = ring[index]!;
    const next = ring[(index + 1) % ring.length]!;
    const factor = current.lon * next.lat - next.lon * current.lat;
    x += (current.lon + next.lon) * factor;
    y += (current.lat + next.lat) * factor;
    factorSum += factor;
  }
  if (Math.abs(factorSum) < 1e-12) {
    const sum = ring.reduce((acc, point) => ({ lon: acc.lon + point.lon, lat: acc.lat + point.lat }), { lon: 0, lat: 0 });
    return { lon: sum.lon / ring.length, lat: sum.lat / ring.length };
  }
  return { lon: x / (3 * factorSum), lat: y / (3 * factorSum) };
}

function pointInRing(point: LonLat, ring: readonly LonLat[]): boolean {
  let inside = false;
  for (let current = 0, previous = ring.length - 1; current < ring.length; previous = current++) {
    const a = ring[current]!;
    const b = ring[previous]!;
    const intersects = (a.lat > point.lat) !== (b.lat > point.lat) &&
      point.lon < ((b.lon - a.lon) * (point.lat - a.lat)) / (b.lat - a.lat) + a.lon;
    if (intersects) inside = !inside;
  }
  return inside;
}

function interiorFallback(outer: readonly LonLat[], holes: readonly (readonly LonLat[])[]): LonLat | null {
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const point of outer) {
    minLon = Math.min(minLon, point.lon);
    maxLon = Math.max(maxLon, point.lon);
    minLat = Math.min(minLat, point.lat);
    maxLat = Math.max(maxLat, point.lat);
  }
  const center = { lon: (minLon + maxLon) / 2, lat: (minLat + maxLat) / 2 };
  if (pointInRing(center, outer) && !holes.some((hole) => pointInRing(center, hole))) return center;
  for (let steps = 8; steps <= 32; steps *= 2) {
    for (let row = 1; row < steps; row++) {
      for (let column = 1; column < steps; column++) {
        const point = {
          lon: minLon + ((maxLon - minLon) * column) / steps,
          lat: minLat + ((maxLat - minLat) * row) / steps,
        };
        if (pointInRing(point, outer) && !holes.some((hole) => pointInRing(point, hole))) return point;
      }
    }
  }
  return outer[0] ?? null;
}

function normalizeLongitude(lon: number): number {
  return ((lon + 180) % 360 + 360) % 360 - 180;
}

async function geonamesPlaces(): Promise<PlaceInput[]> {
  const archive = unzipSync(await download(GEONAMES_URL));
  const filename = Object.keys(archive).find((name) => name.endsWith('cities15000.txt'));
  if (!filename) throw new Error('GeoNames archive does not contain cities15000.txt');
  const lines = strFromU8(archive[filename]!).replace(/^\uFEFF/, '').split(/\r?\n/);
  const places: PlaceInput[] = [];
  for (const line of lines) {
    if (!line) continue;
    const fields = line.split('\t');
    if (fields.length < 19 || fields[6] !== 'P') continue;
    const id = string(fields[0]);
    const name = string(fields[1]);
    const asciiName = string(fields[2]);
    const lat = numeric(fields[4]);
    const lon = numeric(fields[5]);
    if (!id || !name || !asciiName || lat === null || lon === null) continue;
    const population = numeric(fields[14]);
    places.push({
      id,
      source: 'geonames',
      name,
      asciiName,
      countryCode: string(fields[8]),
      featureCode: string(fields[7]) ?? 'P',
      population,
      rank: null,
      lat,
      lon,
    });
  }
  if (places.length < 10_000) throw new Error(`GeoNames file returned only ${places.length} populated places`);
  return places;
}

const [naturalEarth, lakes, elevations, countries, geonames] = await Promise.all([
  naturalEarthPlaces(),
  naturalEarthLakes(),
  naturalEarthElevationPoints(),
  naturalEarthCountries(),
  geonamesPlaces(),
]);
mkdirSync(dirname(OUT), { recursive: true });
rmSync(OUT, { force: true });
const db = new DatabaseSync(OUT);
db.exec(`
  PRAGMA journal_mode = DELETE;
  PRAGMA user_version = 2;
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE places (
    id TEXT NOT NULL,
    source TEXT NOT NULL,
    name TEXT NOT NULL,
    ascii_name TEXT NOT NULL,
    country_code TEXT,
    feature_code TEXT NOT NULL,
    population INTEGER,
    rank INTEGER,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    PRIMARY KEY (source, id)
  ) WITHOUT ROWID;
  CREATE TABLE countries (
    id TEXT NOT NULL PRIMARY KEY,
    iso_a3 TEXT,
    adm0_a3 TEXT NOT NULL,
    name TEXT NOT NULL,
    geometry_type TEXT NOT NULL CHECK (geometry_type IN ('Polygon', 'MultiPolygon')),
    geometry_json TEXT NOT NULL
  ) WITHOUT ROWID;
  CREATE INDEX places_coordinates ON places (lat, lon);
`);

const insert = db.prepare(
  `INSERT INTO places (id, source, name, ascii_name, country_code, feature_code, population, rank, lat, lon)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
);
const meta = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)');
const insertCountry = db.prepare(
  `INSERT INTO countries (id, iso_a3, adm0_a3, name, geometry_type, geometry_json)
   VALUES (?, ?, ?, ?, ?, ?)`,
);

db.exec('BEGIN');
for (const place of [...naturalEarth, ...lakes, ...elevations, ...geonames]) {
  insert.run(
    place.id,
    place.source,
    place.name,
    place.asciiName,
    place.countryCode,
    place.featureCode,
    place.population,
    place.rank,
    place.lat,
    place.lon,
  );
}
for (const country of countries) {
  insertCountry.run(
    country.id,
    country.isoA3,
    country.adm0A3,
    country.name,
    country.geometry.type,
    JSON.stringify(country.geometry),
  );
}
meta.run('natural_earth_version', NATURAL_EARTH_VERSION);
meta.run('natural_earth_source', NATURAL_EARTH_URL);
meta.run('natural_earth_lakes_source', NATURAL_EARTH_LAKES_URL);
meta.run('natural_earth_elevation_points_source', NATURAL_EARTH_ELEVATION_URL);
meta.run('natural_earth_countries_source', NATURAL_EARTH_COUNTRIES_URL);
meta.run('natural_earth_countries_attribution', 'Natural Earth, public domain');
meta.run('natural_earth_countries_count', String(countries.length));
meta.run('natural_earth_attribution', 'Natural Earth, public domain');
meta.run('geonames_source', GEONAMES_URL);
meta.run('geonames_attribution', 'GeoNames, CC BY 4.0');
meta.run('generated_at', new Date().toISOString());
db.exec('COMMIT');
db.exec('VACUUM');
db.close();

console.log(
  `pois.db: ${naturalEarth.length} Natural Earth places + ${lakes.length} lakes + ` +
    `${elevations.length} elevation points + ${geonames.length} GeoNames places, ` +
    `${countries.length} countries, ` +
    `${(statSync(OUT).size / 1e6).toFixed(2)} MB → ${OUT}`,
);
