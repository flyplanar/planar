import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchRoute } from './route-search.ts';

const answer = (body: unknown, status = 200) => ({ status, json: async () => body });
const utcDate = (at: number) => new Date(at).toISOString().slice(0, 10);
const query = { key: 'k', from: 'NCE', to: 'ORY', date: '2026-06-10' };

test('AeroDataBox: two half-days of departures, only those to the destination', async () => {
  const urls: string[] = [];
  const row = (number: string, iata: string, time: string) => ({
    number, status: 'Expected', airline: { name: 'Air Test' }, aircraft: { model: 'Airbus A320' },
    departure: { scheduledTime: { utc: `2026-06-10 ${time}Z`, local: `2026-06-10 ${time}+00:00` } },
    arrival: { airport: { iata }, scheduledTime: { utc: '2026-06-10 20:00Z', local: '2026-06-10 20:00+00:00' } },
  });
  const flights = await searchRoute('aerodatabox', query, utcDate, async (url) => {
    urls.push(url);
    return answer({ departures: urls.length === 1 ? [row('XX 20', 'ORY', '09:00'), row('XX 9', 'CDG', '08:00'), row('XX 10', 'ORY', '07:00')] : [row('XX 30', 'ORY', '18:00')] });
  });
  assert.equal(urls.length, 2);
  assert.match(urls[0]!, /airports\/iata\/NCE\/2026-06-10T00:00\/2026-06-10T11:59/);
  assert.deepEqual(flights.map((f) => f.number), ['XX10', 'XX20', 'XX30']);
  assert.equal(flights[0]!.departureLocal, '07:00');
});

test('FlightAware: the local date decides, not the UTC one', async () => {
  const flights = await searchRoute('flightaware', { ...query, now: Date.parse('2026-06-01T00:00:00Z') }, utcDate, async () => answer({ scheduled: [
    { ident: 'XXX1', ident_iata: 'XX1', scheduled_out: '2026-06-10T10:00:00Z', scheduled_in: '2026-06-10T11:30:00Z', aircraft_type: 'A320' },
    { ident: 'XXX1', ident_iata: 'XX1', scheduled_out: '2026-06-11T10:00:00Z', scheduled_in: '2026-06-11T11:30:00Z' },
  ] }));
  assert.equal(flights.length, 1);
  assert.equal(flights[0]!.departureAt, Date.parse('2026-06-10T10:00:00Z'));
});

test('AirLabs: flights of that weekday, codeshares folded into the operating flight', async () => {
  const flights = await searchRoute('airlabs', query, utcDate, async () => answer({ response: [
    { flight_iata: 'XX1', dep_time: '10:00', arr_time: '11:30', days: ['wed'] },
    { flight_iata: 'YY500', cs_flight_iata: 'XX1', dep_time: '10:00', arr_time: '11:30', days: ['wed'] },
    { flight_iata: 'XX3', dep_time: '08:00', arr_time: '09:30', days: ['thu'] },
  ] }));
  assert.deepEqual(flights.map((f) => f.number), ['XX1']);
});

test('a refused key is reported as such', async () => {
  await assert.rejects(searchRoute('aerodatabox', query, utcDate, async () => answer(null, 401)), { kind: 'auth' });
});
