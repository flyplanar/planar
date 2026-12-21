import { poiCellId, type PoiFeature } from '@planar/flight-engine';
import { distanceM } from '@planar/shared';

const DUPLICATE_DISTANCE_M = 3_000;

export interface PoiShard {
  schema: 1;
  features: PoiFeature[];
}

export function parseGeoNamesCities15000(text: string): PoiFeature[] {
  const out: PoiFeature[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line) continue;
    const fields = line.split('\t');
    if (fields[6] !== 'P') continue;
    const lat = Number(fields[4]);
    const lon = Number(fields[5]);
    const population = Number(fields[14]);
    const name = fields[1]?.trim();
    const id = fields[0]?.trim();
    if (!name || !id || !Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(population)) continue;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;
    out.push({ id: `geonames:${id}`, name, kind: 'city', lat, lon, population });
  }
  return out;
}

/** Accent-, case- and punctuation-insensitive name, so "São Paulo" and "Sao Paulo" match. */
function nameKey(name: string): string {
  return name.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('en').replace(/[^\p{L}\p{N}]+/gu, '');
}

/**
 * Deduplicate features, route them into stable 20° shards, and sort for deterministic releases.
 * A feature of the same kind and name within 3 km of an earlier one is the same place listed by
 * both Natural Earth and GeoNames: the first record is kept, with the larger population.
 */
export function buildPoiShards(features: readonly PoiFeature[]): Map<string, PoiShard> {
  const shards = new Map<string, PoiShard>();
  const byName = new Map<string, PoiFeature[]>();
  for (const feature of features) {
    const name = feature.name.trim().replace(/\s+/g, ' ');
    if (!name || !Number.isFinite(feature.lat) || !Number.isFinite(feature.lon)) continue;
    const key = `${feature.kind}|${nameKey(name) || name.toLocaleLowerCase('en')}`;
    const namesakes = byName.get(key) ?? [];
    const duplicate = namesakes.find((kept) => distanceM(kept, feature) <= DUPLICATE_DISTANCE_M);
    if (duplicate) {
      const population = Math.max(duplicate.population ?? 0, feature.population ?? 0);
      if (population > 0) duplicate.population = population;
      continue;
    }
    const kept: PoiFeature = { ...feature, name };
    namesakes.push(kept);
    byName.set(key, namesakes);
    const id = poiCellId(feature.lat, feature.lon);
    const shard = shards.get(id) ?? { schema: 1 as const, features: [] };
    shard.features.push(kept);
    shards.set(id, shard);
  }
  for (const shard of shards.values()) {
    shard.features.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  }
  return shards;
}
