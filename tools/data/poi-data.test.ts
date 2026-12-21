import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildPoiShards, parseGeoNamesCities15000 } from './poi-data.ts';

test('GeoNames parser keeps valid populated places and their licensed source ids', () => {
  const rows = [
    '123\tParis\tParis\t\t48.8566\t2.3522\tP\tPPLC\tFR\t\t11\t75\t751\t\t2148327\t35\t42\tEurope/Paris\t2026-01-01',
    '124\tSeine\tSeine\t\t48.8\t2.3\tH\tSTM\tFR\t\t11\t75\t751\t\t0\t\t\tEurope/Paris\t2026-01-01',
  ].join('\n');
  assert.deepEqual(parseGeoNamesCities15000(rows), [
    { id: 'geonames:123', name: 'Paris', kind: 'city', lat: 48.8566, lon: 2.3522, population: 2148327 },
  ]);
});

test('features are grouped into stable, sorted corridor shards and duplicates are removed', () => {
  const shards = buildPoiShards([
    { id: 'b', name: 'Paris', kind: 'city', lat: 48.8566, lon: 2.3522 },
    { id: 'a', name: 'Paris', kind: 'city', lat: 48.8566, lon: 2.3522 },
    { id: 'lake', name: 'Lake Geneva', kind: 'lake', lat: 46.4, lon: 6.5 },
  ]);
  assert.equal(shards.size, 1);
  assert.deepEqual(shards.values().next().value?.features.map((feature) => feature.name), ['Paris', 'Lake Geneva']);
  assert.equal(shards.values().next().value?.features.length, 2);
});
