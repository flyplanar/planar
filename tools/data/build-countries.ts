/** Build the compact Natural Earth offline country shapes used by logbook statistics. */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseZip, type FeatureCollection } from 'shpjs';
import type { CountryShape } from '@planar/stats';

const URL = 'https://naciscdn.org/naturalearth/110m/cultural/ne_110m_admin_0_countries.zip';
const OUT = resolve(process.argv[2] ?? '../../packages/stats/src/country-data.ts');

function simplifyRing(points: readonly number[][]): number[] {
  const out: number[] = [];
  let prevLon = Number.NaN;
  let prevLat = Number.NaN;
  for (const point of points) {
    const lon = Math.round(point[0]! * 10);
    const lat = Math.round(point[1]! * 10);
    if (lon === prevLon && lat === prevLat) continue;
    if (Number.isFinite(prevLon) && Math.hypot(lon - prevLon, lat - prevLat) < 1) continue;
    out.push(lon, lat);
    prevLon = lon;
    prevLat = lat;
  }
  if (out.length >= 4) {
    const firstLon = out[0]!;
    const firstLat = out[1]!;
    const lastLon = out[out.length - 2]!;
    const lastLat = out[out.length - 1]!;
    if (firstLon !== lastLon || firstLat !== lastLat) out.push(firstLon, firstLat);
  }
  return out.length >= 8 ? out : [];
}

const response = await fetch(URL, { headers: { 'User-Agent': 'planar-offline-data-build/1.0' } });
if (!response.ok) throw new Error(`Natural Earth countries: HTTP ${response.status}`);
const parsed = await parseZip(new Uint8Array(await response.arrayBuffer()));
const collection = Array.isArray(parsed) ? parsed[0] : parsed;
if (!collection || collection.type !== 'FeatureCollection') throw new Error('Natural Earth countries: unexpected archive');

const countries: CountryShape[] = [];
for (const feature of (collection as FeatureCollection).features) {
  const properties = feature.properties ?? {};
  const code = String(properties.ISO_A2_EH ?? properties.ISO_A2 ?? '').trim();
  const fallbackCode = String(properties.ADM0_A3 ?? '').trim();
  const name = String(properties.NAME_EN ?? properties.NAME ?? '').trim();
  if (!name || (!/^[A-Z]{2}$/.test(code) && !/^[A-Z0-9]{3}$/.test(fallbackCode))) continue;
  const geometry = feature.geometry;
  if (!geometry) continue;
  let polygons: unknown[] = [];
  if (geometry.type === 'Polygon') polygons = [geometry.coordinates];
  else if (geometry.type === 'MultiPolygon') polygons = geometry.coordinates as unknown[];
  const rings = polygons
    .map((polygon) => (polygon as number[][][]).map(simplifyRing).filter((ring) => ring.length))
    .filter((polygon) => polygon.length);
  if (rings.length) countries.push({ code: /^[A-Z]{2}$/.test(code) ? code : fallbackCode, name, polygons: rings });
}
countries.sort((a, b) => a.code.localeCompare(b.code));
writeFileSync(OUT, `/** Generated from Natural Earth 1:110m Admin 0 Countries; public domain. */\nexport const NATURAL_EARTH_COUNTRIES = ${JSON.stringify(countries)} as const;\n`);
console.log(`Built ${countries.length} country shapes (${(Buffer.byteLength(JSON.stringify(countries)) / 1024).toFixed(0)} KiB) → ${OUT}`);
