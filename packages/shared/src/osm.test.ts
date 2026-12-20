import { test } from 'node:test';
import assert from 'node:assert/strict';
import { airportPlanQuery, assembleRings, overpassToAirportPlan, type OverpassElement } from './osm.ts';

test('airportPlanQuery asks for aeroway features around the airport with geometry', () => {
  const q = airportPlanQuery(49.0097, 2.5479);
  assert.match(q, /around:5000,49\.009700,2\.547900/);
  assert.match(q, /out geom;$/);
  assert.match(q, /taxiway\|taxilane/);
});

test('assembleRings joins open segments in any direction', () => {
  const a: [number, number][] = [[0, 0], [1, 0]];
  const b: [number, number][] = [[1, 1], [1, 0]]; // reversed
  const c: [number, number][] = [[1, 1], [0, 1], [0, 0]];
  const rings = assembleRings([a, b, c]);
  assert.equal(rings.length, 1);
  assert.deepEqual(rings[0]![0], rings[0]![rings[0]!.length - 1]);
  assert.equal(rings[0]!.length, 5);
  // An unclosable chain is dropped rather than drawn wrong.
  assert.equal(assembleRings([[[0, 0], [5, 5]]]).length, 0);
});

test('overpassToAirportPlan maps nodes, ways and multipolygons', () => {
  const sq = [
    { lat: 0, lon: 0 },
    { lat: 0, lon: 1 },
    { lat: 1, lon: 1 },
    { lat: 0, lon: 0 },
  ];
  const elements: OverpassElement[] = [
    { type: 'node', id: 1, lat: 49, lon: 2.5, tags: { aeroway: 'gate', ref: 'K42' } },
    { type: 'way', id: 2, tags: { aeroway: 'taxiway', ref: 'A', width: '23 m' }, geometry: [{ lat: 0, lon: 0 }, { lat: 0, lon: 1 }] },
    { type: 'way', id: 3, tags: { aeroway: 'terminal', name: 'T2E' }, geometry: sq },
    {
      type: 'relation',
      id: 4,
      tags: { aeroway: 'apron' },
      members: [
        { type: 'way', role: 'outer', geometry: sq.slice(0, 3) },
        { type: 'way', role: 'outer', geometry: sq.slice(2) },
        { type: 'way', role: 'inner', geometry: sq },
      ],
    },
    { type: 'way', id: 5, tags: { highway: 'service' }, geometry: sq },
  ];
  const plan = overpassToAirportPlan(elements);
  assert.deepEqual(
    plan.features.map((f) => [f.properties.aeroway, f.geometry.type]),
    [
      ['gate', 'Point'],
      ['taxiway', 'LineString'],
      ['terminal', 'Polygon'],
      ['apron', 'MultiPolygon'],
    ],
  );
  assert.equal(plan.features[0]!.properties.ref, 'K42');
  assert.equal(plan.features[1]!.properties.width, 23);
});
