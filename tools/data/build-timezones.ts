/**
 * Builds a separate offline database of simplified IANA timezone polygons after build-pois.ts.
 *
 * Source: timezone-boundary-builder 2026f, full `with-oceans` GeoJSON release. The source
 * database is ODbL 1.0; this generated timezone table remains available under that license.
 *
 *   node tools/data/build-timezones.ts
 */
import { mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { strFromU8, unzipSync } from 'fflate';
import { USER_AGENT } from './protomaps.ts';

const TIMEZONE_BOUNDARY_RELEASE = '2026f';
const TIMEZONE_BOUNDARY_URL =
  `https://github.com/evansiroky/timezone-boundary-builder/releases/download/${TIMEZONE_BOUNDARY_RELEASE}/timezones-with-oceans.geojson.zip`;
const ODBL_URI = 'https://opendatacommons.org/licenses/odbl/1-0/';
const SIMPLIFY_TOLERANCE_DEGREES = 0.002;
const COORDINATE_DECIMALS = 4;
const OUT = resolve(import.meta.dirname, '../../apps/mobile/assets/data/timezones.db');

type Position = [longitude: number, latitude: number];
type Ring = Position[];
type Polygon = Ring[];
type MultiPolygon = Polygon[];

type TimezoneGeometry =
  | { type: 'Polygon'; coordinates: Polygon }
  | { type: 'MultiPolygon'; coordinates: MultiPolygon };

interface Feature {
  properties?: Record<string, unknown>;
  geometry?: { type?: string; coordinates?: unknown };
}

interface FeatureCollection {
  features?: Feature[];
}

interface LonLat {
  lon: number;
  lat: number;
}

function finiteNumber(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function array(value: unknown): unknown[] | null {
  return Array.isArray(value) ? value : null;
}

function parsePosition(value: unknown): Position | null {
  const values = array(value);
  if (!values || values.length < 2) return null;
  const lon = finiteNumber(values[0]);
  const lat = finiteNumber(values[1]);
  if (lon === null || lat === null || Math.abs(lon) > 180 || Math.abs(lat) > 90) return null;
  return [lon, lat];
}

function parseRing(value: unknown): Ring | null {
  const values = array(value);
  if (!values) return null;
  const positions = values.map(parsePosition);
  if (positions.some((position) => position === null)) return null;
  const ring = positions as Position[];
  if (ring.length < 4) return null;
  const first = ring[0]!;
  const last = ring[ring.length - 1]!;
  if (first[0] !== last[0] || first[1] !== last[1]) ring.push([first[0], first[1]]);
  return ring.length >= 4 ? ring : null;
}

function parsePolygon(value: unknown): Polygon | null {
  const values = array(value);
  if (!values || values.length === 0) return null;
  const rings = values.map(parseRing);
  return rings.some((ring) => ring === null) ? null : (rings as Ring[]);
}

function parseGeometry(geometry: Feature['geometry']): TimezoneGeometry | null {
  const values = array(geometry?.coordinates);
  if (!geometry || !values) return null;
  if (geometry.type === 'Polygon') {
    const polygon = parsePolygon(values);
    return polygon ? { type: 'Polygon', coordinates: polygon } : null;
  }
  if (geometry.type === 'MultiPolygon') {
    const polygons = values.map(parsePolygon);
    return polygons.length > 0 && polygons.every((polygon) => polygon !== null)
      ? { type: 'MultiPolygon', coordinates: polygons as Polygon[] }
      : null;
  }
  return null;
}

function unwrapRing(ring: readonly Position[]): LonLat[] {
  const isClosed = ring.length > 3 && ring[0]![0] === ring[ring.length - 1]![0] && ring[0]![1] === ring[ring.length - 1]![1];
  const open = isClosed ? ring.slice(0, -1) : ring;
  if (open.length === 0) return [];
  const out: LonLat[] = [{ lon: open[0]![0], lat: open[0]![1] }];
  for (const [lonValue, lat] of open.slice(1)) {
    const previousLon = out[out.length - 1]!.lon;
    let lon = lonValue;
    while (lon - previousLon > 180) lon -= 360;
    while (lon - previousLon < -180) lon += 360;
    out.push({ lon, lat });
  }
  return out;
}

function pointSegmentDistanceSquared(point: LonLat, start: LonLat, end: LonLat): number {
  const dx = end.lon - start.lon;
  const dy = end.lat - start.lat;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0
    ? 0
    : Math.max(0, Math.min(1, ((point.lon - start.lon) * dx + (point.lat - start.lat) * dy) / lengthSquared));
  const nearestLon = start.lon + t * dx;
  const nearestLat = start.lat + t * dy;
  return (point.lon - nearestLon) ** 2 + (point.lat - nearestLat) ** 2;
}

/** Douglas–Peucker simplification for one open ring arc. */
function simplifyArc(points: readonly LonLat[], toleranceSquared: number): LonLat[] {
  if (points.length <= 2) return [...points];
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [startIndex, endIndex] = stack.pop()!;
    const start = points[startIndex]!;
    const end = points[endIndex]!;
    let maximum = toleranceSquared;
    let farthest = -1;
    for (let index = startIndex + 1; index < endIndex; index++) {
      const distance = pointSegmentDistanceSquared(points[index]!, start, end);
      if (distance > maximum) {
        maximum = distance;
        farthest = index;
      }
    }
    if (farthest >= 0) {
      keep[farthest] = 1;
      stack.push([startIndex, farthest], [farthest, endIndex]);
    }
  }
  return points.filter((_, index) => keep[index] === 1);
}

function normalizeLongitude(lon: number): number {
  return ((lon + 180) % 360 + 360) % 360 - 180;
}

function rounded(value: number): number {
  return Math.round(value * 10 ** COORDINATE_DECIMALS) / 10 ** COORDINATE_DECIMALS;
}

function simplifyRing(ring: readonly Position[]): Ring {
  const open = unwrapRing(ring);
  if (open.length <= 3) return [...ring];
  const first = open[0]!;
  let farthestIndex = 1;
  let farthestDistance = -1;
  for (let index = 1; index < open.length; index++) {
    const point = open[index]!;
    const distance = (point.lon - first.lon) ** 2 + (point.lat - first.lat) ** 2;
    if (distance > farthestDistance) {
      farthestIndex = index;
      farthestDistance = distance;
    }
  }
  const last = open[open.length - 1]!;
  const closingLon = first.lon + 360 * Math.round((last.lon - first.lon) / 360);
  const closed = [...open, { lon: closingLon, lat: first.lat }];
  const firstArc = simplifyArc(closed.slice(0, farthestIndex + 1), SIMPLIFY_TOLERANCE_DEGREES ** 2);
  const secondArc = simplifyArc(closed.slice(farthestIndex), SIMPLIFY_TOLERANCE_DEGREES ** 2);
  const simplified = [...firstArc, ...secondArc.slice(1)];
  const coordinates = simplified.map(({ lon, lat }) => [rounded(normalizeLongitude(lon)), rounded(lat)] as Position);
  if (coordinates.length < 4) return [...ring];
  const start = coordinates[0]!;
  const end = coordinates[coordinates.length - 1]!;
  if (start[0] !== end[0] || start[1] !== end[1]) coordinates.push([start[0], start[1]]);
  return coordinates.length >= 4 ? coordinates : [...ring];
}

function simplifyGeometry(geometry: TimezoneGeometry): TimezoneGeometry {
  if (geometry.type === 'Polygon') {
    return { type: 'Polygon', coordinates: geometry.coordinates.map(simplifyRing) };
  }
  return { type: 'MultiPolygon', coordinates: geometry.coordinates.map((polygon) => polygon.map(simplifyRing)) };
}

async function loadTimezoneGeometries(): Promise<Map<string, TimezoneGeometry>> {
  const response = await fetch(TIMEZONE_BOUNDARY_URL, { headers: USER_AGENT });
  if (!response.ok) throw new Error(`Timezone boundary release ${TIMEZONE_BOUNDARY_RELEASE}: HTTP ${response.status}`);
  const archive = unzipSync(new Uint8Array(await response.arrayBuffer()));
  const filename = Object.keys(archive).find((name) => name.endsWith('combined-with-oceans.json'));
  if (!filename) throw new Error('Timezone boundary archive has no combined-with-oceans.json file');
  const collection = JSON.parse(strFromU8(archive[filename]!)) as FeatureCollection;
  if (!Array.isArray(collection.features)) throw new Error('Timezone boundary file has no feature list');

  const areas = new Map<string, TimezoneGeometry>();
  for (const feature of collection.features) {
    const tzid = typeof feature.properties?.tzid === 'string' ? feature.properties.tzid.trim() : '';
    const geometry = parseGeometry(feature.geometry);
    if (!tzid || !geometry) continue;
    const previous = areas.get(tzid);
    if (!previous) {
      areas.set(tzid, geometry);
      continue;
    }
    const previousPolygons = previous.type === 'Polygon' ? [previous.coordinates] : previous.coordinates;
    const nextPolygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    areas.set(tzid, {
      type: 'MultiPolygon',
      coordinates: [...previousPolygons, ...nextPolygons],
    });
  }
  if (areas.size < 300) throw new Error(`Timezone boundary release returned only ${areas.size} IANA timezone areas`);
  return areas;
}

const timezoneAreas = await loadTimezoneGeometries();
mkdirSync(dirname(OUT), { recursive: true });
const db = new DatabaseSync(OUT);
db.exec(`
  PRAGMA journal_mode = DELETE;
  PRAGMA user_version = 1;
  CREATE TABLE IF NOT EXISTS meta (key TEXT NOT NULL PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS timezones (
    tzid TEXT NOT NULL PRIMARY KEY,
    geometry_type TEXT NOT NULL CHECK (geometry_type IN ('Polygon', 'MultiPolygon')),
    geometry_json TEXT NOT NULL
  ) WITHOUT ROWID;
  BEGIN;
  DELETE FROM timezones;
`);
const insertTimezone = db.prepare(
  `INSERT INTO timezones (tzid, geometry_type, geometry_json) VALUES (?, ?, ?)
   ON CONFLICT(tzid) DO UPDATE SET geometry_type = excluded.geometry_type, geometry_json = excluded.geometry_json`,
);
const insertMeta = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
let coordinates = 0;
for (const [tzid, sourceGeometry] of timezoneAreas) {
  const geometry = simplifyGeometry(sourceGeometry);
  const rings = geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flat();
  coordinates += rings.reduce((sum, ring) => sum + ring.length, 0);
  insertTimezone.run(tzid, geometry.type, JSON.stringify(geometry));
}
insertMeta.run('timezone_boundary_release', TIMEZONE_BOUNDARY_RELEASE);
insertMeta.run('timezone_boundary_source', TIMEZONE_BOUNDARY_URL);
insertMeta.run('timezone_boundary_variant', 'with-oceans comprehensive IANA identifiers');
insertMeta.run('timezone_boundary_tolerance_degrees', String(SIMPLIFY_TOLERANCE_DEGREES));
insertMeta.run('timezone_boundary_license', 'Open Database License 1.0');
insertMeta.run('timezone_boundary_license_uri', ODBL_URI);
insertMeta.run(
  'timezone_boundary_attribution',
  `Timezone polygons from timezone-boundary-builder ${TIMEZONE_BOUNDARY_RELEASE}, derived from OpenStreetMap; simplified by Planar to ${SIMPLIFY_TOLERANCE_DEGREES} degrees and rounded to ${COORDINATE_DECIMALS} decimal places; ODbL 1.0 (${ODBL_URI})`,
);
db.exec('COMMIT; VACUUM;');
db.close();

console.log(
  `timezones.db: ${timezoneAreas.size} timezone IDs + ${coordinates.toLocaleString('en')} coordinates ` +
    `(${(statSync(OUT).size / 1e6).toFixed(2)} MB) → ${OUT}`,
);
