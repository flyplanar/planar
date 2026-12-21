/** Build named offline POI shards from official Natural Earth layers and GeoNames cities15000. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { unzipSync } from 'fflate';
import { parseZip, type FeatureCollection } from 'shpjs';
import type { PoiFeature, PoiKind } from '@planar/flight-engine';
import { buildPoiShards, parseGeoNamesCities15000 } from './poi-data.ts';

const NATURAL_EARTH = 'https://naciscdn.org/naturalearth/110m';
const GEONAMES = 'https://download.geonames.org/export/dump/cities15000.zip';
const UA = { 'User-Agent': 'planar-offline-data-build/1.0' };
const output = resolve(process.argv[2] ?? 'dist/pois');

async function fetchBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url, { headers: UA });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

function coordinatesFor(geometry: { type: string; coordinates: unknown }): [number, number] | null {
  if (geometry.type === 'Point') {
    const point = geometry.coordinates as number[];
    return Number.isFinite(point[0]) && Number.isFinite(point[1]) ? [point[0]!, point[1]!] : null;
  }
  const points: number[][] = [];
  const visit = (value: unknown) => {
    if (!Array.isArray(value)) return;
    if (value.length >= 2 && typeof value[0] === 'number' && typeof value[1] === 'number') {
      points.push(value as number[]);
      return;
    }
    for (const child of value) visit(child);
  };
  visit(geometry.coordinates);
  if (!points.length) return null;
  const lon = points.reduce((sum, point) => sum + point[0]!, 0) / points.length;
  const lat = points.reduce((sum, point) => sum + point[1]!, 0) / points.length;
  return [lon, lat];
}

function naturalEarthFeatures(collection: FeatureCollection, kind: PoiKind, prefix: string): PoiFeature[] {
  const out: PoiFeature[] = [];
  for (const [index, feature] of collection.features.entries()) {
    if (!feature.geometry) continue;
    const coords = coordinatesFor(feature.geometry);
    const props = feature.properties ?? {};
    const name = String(props.NAME ?? props.name ?? props.NAME_EN ?? '').trim();
    if (!coords || !name) continue;
    const [lon, lat] = coords;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;
    const population = Number(props.POP_MAX ?? props.pop_max);
    out.push({ id: `${prefix}:${index}`, name, kind, lat, lon, ...(Number.isFinite(population) && population > 0 ? { population } : {}) });
  }
  return out;
}

async function naturalEarthLayer(url: string, kind: PoiKind, id: string): Promise<PoiFeature[]> {
  const parsed = await parseZip(await fetchBytes(url));
  const collection = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!collection || collection.type !== 'FeatureCollection') throw new Error(`${id}: unexpected Natural Earth archive`);
  return naturalEarthFeatures(collection, kind, `natural-earth:${id}`);
}

const [places, lakes, mountains, citiesArchive] = await Promise.all([
  naturalEarthLayer(`${NATURAL_EARTH}/cultural/ne_110m_populated_places.zip`, 'city', 'places'),
  naturalEarthLayer(`${NATURAL_EARTH}/physical/ne_110m_lakes.zip`, 'lake', 'lakes'),
  naturalEarthLayer(`${NATURAL_EARTH}/physical/ne_110m_geography_regions_elevation_points.zip`, 'mountain', 'elevation'),
  fetchBytes(GEONAMES),
]);
const cityFile = Object.entries(unzipSync(citiesArchive)).find(([name]) => name.endsWith('cities15000.txt'))?.[1];
if (!cityFile) throw new Error('GeoNames cities15000.txt is missing from the archive');
const geonames = parseGeoNamesCities15000(new TextDecoder().decode(cityFile));
const shards = buildPoiShards([...places, ...lakes, ...mountains, ...geonames]);
mkdirSync(output, { recursive: true });
let features = 0;
for (const [id, shard] of shards) {
  const file = resolve(output, `poi-${id}.json`);
  writeFileSync(file, `${JSON.stringify(shard)}\n`);
  features += shard.features.length;
}
console.log(`Built ${features} POIs in ${shards.size} shards at ${output}`);
