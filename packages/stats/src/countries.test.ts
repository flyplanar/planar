import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NATURAL_EARTH_COUNTRIES } from './country-data.ts';
import { countryAt, countriesAlongPath, type CountryShape } from './countries.ts';

const box = (code: string, west: number, south: number, east: number, north: number): CountryShape => ({
  code,
  name: code,
  polygons: [[[west * 10, south * 10, east * 10, south * 10, east * 10, north * 10, west * 10, north * 10, west * 10, south * 10]]],
});

test('finds real Natural Earth airport countries without a network request', () => {
  assert.equal(countryAt({ lat: 49.0097, lon: 2.5479 }, NATURAL_EARTH_COUNTRIES)?.code, 'FR');
  assert.equal(countryAt({ lat: 40.6413, lon: -73.7781 }, NATURAL_EARTH_COUNTRIES)?.code, 'US');
  assert.equal(countryAt({ lat: 0, lon: -30 }, NATURAL_EARTH_COUNTRIES), null);
});

test('preserves the CDG–JFK route country order with prepared country geometry', () => {
  assert.deepEqual(
    countriesAlongPath(
      [
        { lat: 49.0097, lon: 2.5479 },
        { lat: 40.6413, lon: -73.7781 },
      ],
      NATURAL_EARTH_COUNTRIES,
    ),
    ['FR', 'GB', 'CA', 'US'],
  );
});

test('honours polygon holes and returns countries in route order', () => {
  const outer = [0, 0, 100, 0, 100, 100, 0, 100, 0, 0];
  const hole = [40, 40, 60, 40, 60, 60, 40, 60, 40, 40];
  const country: CountryShape = { code: 'AA', name: 'A', polygons: [[outer, hole]] };
  assert.equal(countryAt({ lat: 2, lon: 2 }, [country])?.code, 'AA');
  assert.equal(countryAt({ lat: 5, lon: 5 }, [country]), null);
  assert.deepEqual(countriesAlongPath([{ lat: 2, lon: -1 }, { lat: 2, lon: 11 }], [box('AA', 0, 0, 5, 10), box('BB', 5, 0, 10, 10)]), ['AA', 'BB']);
});
