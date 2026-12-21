import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planPoiShards, poiCellId, poiCellsForRoute, poisNearRoute, type PoiFeature } from './poi.ts';

const northbound = [{ lat: 0, lon: 0 }, { lat: 10, lon: 0 }];

test('shard ids cover the globe and normalize the antimeridian', () => {
  assert.equal(poiCellId(0, 180), poiCellId(0, -180));
  assert.equal(poiCellId(90, 360), '08-09');
  assert.equal(poiCellId(-90, -180), '00-00');
});

test('route corridor selects cells on both sides and across the antimeridian', () => {
  const routeCells = poiCellsForRoute(northbound, 100_000);
  assert.ok(routeCells.has(poiCellId(5, 0)));
  assert.ok(routeCells.has(poiCellId(5, 1)));
  assert.ok(routeCells.has(poiCellId(5, -1)));
  const dateline = poiCellsForRoute([{ lat: 0, lon: 179 }, { lat: 0, lon: 181 }], 100_000);
  assert.ok(dateline.has(poiCellId(0, 179.5)));
  assert.ok(dateline.has(poiCellId(0, -179.5)));
});

test('shard plans choose a narrower corridor under the byte budget', () => {
  const route = northbound;
  const available = [...poiCellsForRoute(route, 80_000)].map((id, i) => ({ id, bytes: i ? 2_000 : 100_000 }));
  const plan = planPoiShards(route, available, 20_000, [80_000, 0]);
  assert.equal(plan.corridorM, 0);
  assert.ok(plan.sourceBytes <= 20_000);
});

test('POIs are sorted along the route and assigned to the aircraft left/right', () => {
  const places: PoiFeature[] = [
    { id: 'east', name: 'Right town', kind: 'city', lat: 5, lon: 0.3 },
    { id: 'west', name: 'Left lake', kind: 'lake', lat: 6, lon: -0.2 },
    { id: 'far', name: 'Far', kind: 'mountain', lat: 5, lon: 5 },
  ];
  const pois = poisNearRoute(places, northbound, 100_000);
  assert.deepEqual(pois.map((poi) => poi.id), ['east', 'west']);
  assert.equal(pois[0]!.side, 'right');
  assert.equal(pois[1]!.side, 'left');
  assert.ok(pois[0]!.distanceM > 30_000 && pois[0]!.distanceM < 40_000);
});
