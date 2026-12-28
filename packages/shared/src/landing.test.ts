import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AircraftPosition } from './aircraft-trace.ts';
import { aeroDataBoxReport } from './aerodatabox.ts';
import { arrivalInstant } from './flight-end.ts';
import { flightMoment, refineMoment, type LivePosition } from './flight-moment.ts';
import { touchdownIn, withKnownLanding, withSeenLanding } from './landing.ts';

const T = (iso: string) => Date.parse(iso);
const MIN = 60_000;
const HKG = { lat: 22.31, lon: 113.91 };
const HAN = { lat: 21.22, lon: 105.81 };
const flight = { departure_date: '2026-12-28', departure_at: T('2026-12-28T00:50:00Z'), duration_min: null };
const ends = { departure: HKG, arrival: HAN, departureAt: flight.departure_at };
const NOW = T('2026-12-28T09:52:00Z');

// CX 741 as AeroDataBox still gave it seven hours after it had landed, at 09:57 in Hanoi.
const stuck = (fetchedAt = NOW, lastUpdatedUtc = '2026-12-28 01:20Z') =>
  aeroDataBoxReport(
    {
      number: 'CX 741',
      status: 'EnRoute',
      lastUpdatedUtc,
      departure: { airport: { icao: 'VHHH', iata: 'HKG' }, scheduledTime: { utc: '2026-12-28 00:50Z', local: '2026-12-28 08:50+08:00' }, revisedTime: { utc: '2026-12-28 00:50Z', local: '2026-12-28 08:50+08:00' } },
      arrival: { airport: { icao: 'VVNB', iata: 'HAN' }, scheduledTime: { utc: '2026-12-28 03:05Z', local: '2026-12-28 10:05+07:00' }, predictedTime: { utc: '2026-12-28 03:33Z', local: '2026-12-28 10:33+07:00' } },
      aircraft: { reg: 'B-HPB', modeS: '789243' },
    },
    fetchedAt,
  );

test('a flight its provider never closed does not stay in the air, however recent the answer', () => {
  assert.equal(flightMoment(flight, stuck(), NOW).kind, 'assumedLanded');
  const expected = T('2026-12-28T03:33:00Z');
  assert.equal(flightMoment(flight, stuck(expected), expected + 10 * MIN).kind, 'airborne');
  assert.equal(flightMoment(flight, stuck(expected + 25 * MIN), expected + 25 * MIN).kind, 'assumedLanded');
  // The provider had news after the expected arrival: it is only late.
  const news = stuck(expected + 40 * MIN, '2026-12-28 03:50Z');
  assert.equal(flightMoment(flight, news, expected + 40 * MIN).kind, 'airborne');
  assert.equal(flightMoment(flight, news, expected + 3 * 60 * MIN).kind, 'assumedLanded');
});

test('an arrival left on time after a late departure moves with it', () => {
  const report = stuck();
  const late = { ...report, departure: { ...report.departure, gateTime: { ...report.departure.gateTime, actual: '2026-12-28T04:50:00.000Z' } }, arrival: { ...report.arrival, gateTime: { ...report.arrival.gateTime, estimated: null } } };
  assert.equal(arrivalInstant(flight, late), T('2026-12-28T07:05:00Z'));
  const byRunway = { ...late, departure: { ...late.departure, gateTime: { ...late.departure.gateTime, estimated: null, actual: null }, runwayTime: { ...late.departure.runwayTime, actual: '2026-12-28T04:50:00.000Z' } } };
  assert.equal(arrivalInstant(flight, byRunway), T('2026-12-28T07:05:00Z'));
  assert.equal(arrivalInstant(flight, report), T('2026-12-28T03:33:00Z'));
});

const point = (at: string, place: { lat: number; lon: number }, altitudeFt: number): AircraftPosition => ({ t: T(`2026-12-28T${at}Z`), ...place, altitudeFt, groundSpeedKt: null, trackDeg: null });
const way = [point('00:55:00', HKG, 0), point('01:15:00', { lat: 22, lon: 113.5 }, 9_000), point('02:00:00', { lat: 21.6, lon: 110 }, 36_000)];

test('the touchdown is the first time on the ground of the destination, after having left', () => {
  const next = [point('02:51:00', HAN, 0), point('02:57:00', HAN, 0), point('04:30:00', { lat: 21.5, lon: 107 }, 20_000)];
  assert.equal(touchdownIn([...way, ...next], ends, NOW), T('2026-12-28T02:51:00Z'));
  // Without its way from Hong Kong, it is the landing of another flight.
  assert.equal(touchdownIn(next, ends, NOW), null);
  assert.equal(touchdownIn(way, ends, NOW), null);
});

test('a last approach followed by silence is a landing, not one of a minute ago', () => {
  const approach = [...way, point('02:49:00', { lat: 21.22, lon: 105.94 }, 3_000)];
  const at = touchdownIn(approach, ends, NOW);
  assert.ok(at !== null && at > T('2026-12-28T02:50:00Z') && at < T('2026-12-28T02:55:00Z'));
  assert.equal(touchdownIn(approach, ends, T('2026-12-28T02:50:00Z')), null);
});

test('a landing that was seen gives the time and the delay of the arrival, and stays known', () => {
  const seen = withSeenLanding(stuck(), T('2026-12-28T02:51:30Z'), 'adsb.lol');
  assert.equal(seen.status, 'landed');
  assert.equal(seen.arrival.estimatedLocal, '09:51');
  assert.equal(seen.arrivalDelayMinutes, -13);
  assert.deepEqual(flightMoment(flight, seen, NOW), { kind: 'arrived', at: T('2026-12-28T02:51:30Z'), next: null });
  assert.equal(withKnownLanding(seen, stuck()).arrival.estimatedLocal, '09:51');
  assert.equal(withKnownLanding(stuck(), stuck()).status, 'airborne');
  const closed = { ...stuck(), status: 'arrived' as const };
  assert.equal(withKnownLanding(seen, closed), closed);
  // FlightAware forbids any other live source beside its data.
  for (const own of [{ ...stuck(), provider: 'flightaware' as const }, { ...stuck(), provider: 'instance' as const, source: 'flightaware' }]) assert.equal(withKnownLanding(seen, own), own);
});

test('an overdue flight seen on its way is still in the air; its next flight is not it', () => {
  const overdue = { kind: 'assumedLanded', at: null, next: null } as const;
  const position = (over: Partial<LivePosition>): LivePosition => ({ lat: 21.9, lon: 110, t: NOW, altitudeFt: 34_000, groundSpeedKt: 420, trackDeg: 262, onGround: false, leg: 'cruise', ...over });
  assert.equal(refineMoment(overdue, position({}), HKG, HAN).kind, 'airborne');
  assert.equal(refineMoment(overdue, position({ ...HAN, onGround: true }), HKG, HAN).kind, 'assumedLanded');
  assert.equal(refineMoment(overdue, position({ lat: 21.3, lon: 106.1, altitudeFt: 6_000, leg: 'climb' }), HKG, HAN).kind, 'assumedLanded');
  assert.equal(refineMoment(overdue, null, HKG, HAN).kind, 'assumedLanded');
});
