import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FlightStatusReport, ProviderEndpoint } from './aerodatabox.ts';
import { blockTime, flightMoment, flightSign, isOnItsWay, legOf, refineMoment, timeProgress, withFormerGate, type FlightPlaces, type LivePosition } from './flight-moment.ts';

const MIN = 60_000;
// Hong Kong to Hanoi: 08:50 to 10:05 on the boards, one time zone apart.
const DEP = Date.parse('2026-12-28T00:50:00Z');
const ARR = Date.parse('2026-12-28T03:05:00Z');
const iso = (at: number | null) => (at === null ? null : new Date(at).toISOString());
const flight = { departure_date: '2026-12-28', departure_at: DEP, duration_min: null };

type Times = { scheduled?: number | null; estimated?: number | null; actual?: number | null };
const times = ({ scheduled = null, estimated = null, actual = null }: Times = {}) => ({ scheduled: iso(scheduled), estimated: iso(estimated), actual: iso(actual) });
const end = (gate: Times, runway: Times = {}, more: Partial<ProviderEndpoint> = {}) => ({ gate: null, terminal: null, ...more, gateTime: times(gate), runwayTime: times(runway) }) as ProviderEndpoint;
const report = (over: Partial<FlightStatusReport> = {}) =>
  ({ provider: 'aerodatabox', status: 'scheduled', fetchedAt: DEP - 5 * MIN, departure: end({ scheduled: DEP }), arrival: end({ scheduled: ARR }), ...over }) as FlightStatusReport;

test('a departure in the last seconds, or just passed, is never "already gone"', () => {
  assert.deepEqual(flightMoment(flight, report(), DEP - 10_000), { kind: 'before', at: DEP, next: 'gate' });
  assert.equal(flightMoment(flight, report(), DEP + MIN).kind, 'awaiting');
  // Asked again since, the provider still says it has not left.
  assert.equal(flightMoment(flight, report({ fetchedAt: DEP + 40 * MIN }), DEP + 45 * MIN).kind, 'awaiting');
  assert.equal(flightMoment(flight, report(), DEP + 30 * MIN).kind, 'assumed');
  assert.equal(flightMoment(flight, report(), ARR + MIN).kind, 'assumedLanded');
  // Without any provider the clock is all there is.
  assert.equal(flightMoment(flight, null, DEP + MIN).kind, 'assumed');
});

test('taxi is only told by a provider that separates the gate from the runway', () => {
  const takeoff = DEP + 25 * MIN;
  const left = { status: 'departed', departure: end({ scheduled: DEP, actual: DEP + 3 * MIN }, { estimated: takeoff }) } as const;
  assert.deepEqual(flightMoment(flight, report({ ...left, provider: 'flightaware' }), DEP + 5 * MIN), { kind: 'taxi', at: takeoff, next: 'takeoff' });
  assert.equal(flightMoment(flight, report({ ...left, provider: 'instance', source: 'flightaware' }), DEP + 5 * MIN).kind, 'taxi');
  assert.deepEqual(flightMoment(flight, report(left), DEP + 5 * MIN), { kind: 'departed', at: ARR, next: 'arrival' });
});

test('in the air, then on the runway, then at the gate', () => {
  const landing = ARR - 8 * MIN;
  const air = report({ status: 'airborne', arrival: end({ scheduled: ARR }, { estimated: landing }) });
  assert.deepEqual(flightMoment(flight, air, DEP + 60 * MIN), { kind: 'airborne', at: landing, next: 'landing' });
  const down = report({ status: 'landed', fetchedAt: ARR, arrival: end({ scheduled: ARR }, { actual: landing }) });
  assert.equal(flightMoment(flight, down, ARR).kind, 'landed');
  assert.equal(flightMoment(flight, down, ARR + 60 * MIN).kind, 'arrived');
  // Still flying well past a stale estimate when the provider had news since; not because it was just asked.
  assert.equal(flightMoment(flight, { ...air, updatedAt: iso(ARR + 60 * MIN)! }, ARR + 90 * MIN).kind, 'airborne');
  assert.equal(flightMoment(flight, { ...air, fetchedAt: ARR + 89 * MIN }, ARR + 90 * MIN).kind, 'assumedLanded');
  assert.equal(flightMoment(flight, air, ARR + 24 * 60 * MIN).kind, 'assumedLanded');
});

test('the duration compares instants, not the local times of two airports', () => {
  assert.deepEqual(blockTime(flight, report(), 846_000), { minutes: 135, estimated: false });
  // A late departure with an arrival nobody updated does not shorten the flight.
  assert.equal(blockTime(flight, report({ departure: end({ scheduled: DEP, actual: DEP + 60 * MIN }) }), 846_000).minutes, 135);
  assert.deepEqual(blockTime({ ...flight, duration_min: 140 }, null, 846_000), { minutes: 140, estimated: false });
  assert.equal(blockTime(flight, null, 846_000).estimated, true);
  assert.equal(blockTime({ ...flight, dep_actual_at: DEP, arr_actual_at: ARR + 5 * MIN }, report(), 846_000).minutes, 140);
});

test('progress stays at the gate until the flight has left', () => {
  assert.equal(timeProgress(flight, report(), DEP + MIN), 0);
  const middle = timeProgress(flight, report({ status: 'airborne' }), (DEP + ARR) / 2);
  assert.ok(middle !== null && Math.abs(middle - 0.5) < 0.01);
  assert.equal(timeProgress(flight, report({ status: 'arrived' }), ARR), 1);
});

test('the sign shows one thing at a time, and nothing when nothing is known', () => {
  const none: FlightPlaces = { depTerminal: null, depDesk: null, depGate: null, arrTerminal: null, arrGate: null, arrBelt: null };
  const all: FlightPlaces = { depTerminal: '1', depDesk: 'C', depGate: '30', arrTerminal: '2', arrGate: '12', arrBelt: '4' };
  const at = (kind: Parameters<typeof flightSign>[1]['kind'], places = all, ahead = 30) => flightSign(places, { kind, at: DEP, next: null }, DEP - ahead * MIN, '24');
  assert.deepEqual(at('before'), { kind: 'gate', value: '30', terminal: '1', was: '24' });
  assert.equal(at('before', all, 180)?.kind, 'desk');
  assert.equal(at('taxi')?.kind, 'gate');
  assert.deepEqual(at('airborne'), { kind: 'arrivalGate', value: '12', terminal: '2', was: null });
  assert.deepEqual(at('arrived'), { kind: 'belt', value: '4', terminal: '2', was: null });
  assert.deepEqual(at('before', { ...none, depTerminal: '1' }), { kind: 'terminal', value: '1', terminal: null, was: null });
  assert.equal(at('before', none), null);
  assert.equal(at('cancelled'), null);
});

test('a replaced gate is remembered, one that comes back is not', () => {
  const gate = (value: string | null, formerGate?: string) => ({ ...report({ departure: end({ scheduled: DEP }, {}, { gate: value }) }), ...(formerGate ? { formerGate } : {}) });
  assert.equal(withFormerGate(null, gate('30')).formerGate, undefined);
  const moved = withFormerGate(gate('24'), gate('30'));
  assert.equal(moved.formerGate, '24');
  assert.equal(withFormerGate(moved, gate('30')).formerGate, '24');
  assert.equal(withFormerGate(withFormerGate(gate('24'), gate(null)), gate('24')).formerGate, undefined);
  assert.equal(withFormerGate(withFormerGate(gate('24'), gate(null)), gate('30')).formerGate, '24');
});

const HKG = { lat: 22.31, lon: 113.91 };
const HAN = { lat: 21.22, lon: 105.81 };
const position = (over: Partial<LivePosition>): LivePosition => ({ lat: 21.9, lon: 110, t: DEP, altitudeFt: 34_000, groundSpeedKt: 420, trackDeg: 262, onGround: false, leg: null, ...over });

test('an aircraft still on its previous flight is not taken for this one', () => {
  assert.equal(isOnItsWay(position({}), HKG, HAN), true);
  assert.equal(isOnItsWay(position({ trackDeg: 80 }), HKG, HAN), false);
  assert.equal(isOnItsWay(position({ lat: 35, lon: 139 }), HKG, HAN), false);
  assert.equal(isOnItsWay(position({ ...HKG, onGround: true, trackDeg: 80 }), HKG, HAN), true);
});

test('a position tells the taxiway from the sky, and never undoes an arrival', () => {
  const left = { kind: 'departed', at: ARR, next: 'arrival' } as const;
  assert.equal(refineMoment(left, position({ ...HKG, onGround: true }), HKG, HAN).kind, 'taxi');
  assert.equal(refineMoment(left, position({}), HKG, HAN).kind, 'airborne');
  assert.equal(refineMoment({ ...left, kind: 'airborne' }, position({ ...HAN, onGround: true }), HKG, HAN).kind, 'landed');
  assert.equal(refineMoment({ kind: 'arrived', at: ARR, next: null }, position({}), HKG, HAN).kind, 'arrived');
  assert.equal(legOf(34_000, 0), 'cruise');
  assert.equal(legOf(8_000, -1_200), 'descent');
  assert.equal(legOf(34_000, null), null);
});
