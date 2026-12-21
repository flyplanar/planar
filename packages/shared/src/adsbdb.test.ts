import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flightIcaoCallsigns, lookupRoute, type JsonFetch } from './adsbdb.ts';

const AFR6 = {
  response: {
    flightroute: {
      callsign: 'AFR6',
      callsign_icao: 'AFR6',
      callsign_iata: 'AF6',
      airline: { name: 'Air France', icao: 'AFR', iata: 'AF', country: 'France', country_iso: 'FR', callsign: 'AIRFRANS' },
      origin: { country_iso_name: 'FR', country_name: 'France', elevation: 392, iata_code: 'CDG', icao_code: 'LFPG', latitude: 49.0128, longitude: 2.55, municipality: 'Paris', name: 'Charles de Gaulle International Airport' },
      destination: { country_iso_name: 'US', country_name: 'United States', elevation: 13, iata_code: 'JFK', icao_code: 'KJFK', latitude: 40.6398, longitude: -73.7789, municipality: 'New York', name: 'John F Kennedy International Airport' },
    },
  },
};

function fake(routes: Record<string, unknown>): { get: JsonFetch; calls: string[] } {
  const calls: string[] = [];
  const get: JsonFetch = async (url) => {
    calls.push(url);
    const path = url.replace('https://api.adsbdb.com/v0/', '');
    if (path === 'airline/AF') return { status: 200, json: async () => ({ response: [{ icao: 'AFN' }, { icao: 'AFR' }] }) };
    const body = routes[path];
    return body ? { status: 200, json: async () => body } : { status: 404, json: async () => ({ response: 'unknown callsign' }) };
  };
  return { get, calls };
}

test('lookupRoute resolves an IATA flight number through the airline ICAO codes', async () => {
  const { get, calls } = fake({ 'callsign/AFR6': AFR6 });
  const route = await lookupRoute('AF 6', get);
  assert.equal(route?.origin.icao, 'LFPG');
  assert.equal(route?.destination.iata, 'JFK');
  assert.equal(route?.airline?.name, 'Air France');
  assert.deepEqual(calls.map((c) => c.split('/v0/')[1]), ['airline/AF', 'callsign/AFN6', 'callsign/AFR6']);
});

test('flightIcaoCallsigns resolves the same exact candidates as route lookup', async () => {
  const { get, calls } = fake({});
  assert.deepEqual(await flightIcaoCallsigns('AF 006', get), ['AFN6', 'AFR6']);
  assert.deepEqual(calls.map((url) => url.split('/v0/')[1]), ['airline/AF']);
  assert.deepEqual(await flightIcaoCallsigns('not a flight', get), []);
});

test('lookupRoute accepts ICAO callsigns directly and returns null when unknown', async () => {
  const { get, calls } = fake({ 'callsign/AFR6': AFR6 });
  assert.equal((await lookupRoute('AFR6', get))?.callsign, 'AFR6');
  assert.equal(calls.length, 1);
  assert.equal(await lookupRoute('AF 9999', fake({}).get), null);
  assert.equal(await lookupRoute('not a flight', fake({}).get), null);
});
