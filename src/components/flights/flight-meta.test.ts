import assert from 'node:assert/strict';
import { test } from 'node:test';
import { departureInstantOf, type FlightStatusReport } from '@planar/shared';
import { countdownLabel, daysUntil, delayTone, flightState, withAlpha as flightMetaAlpha } from './flight-meta.ts';
import { daysFromToday } from '../flight/date.ts';
import { phaseText, terminalPlate } from '../flight/moment.ts';
import { isTroubled, phaseOf, statusSummary, timeTone, withAlpha } from '../flight/look.ts';

const t = ((key: string, values?: Record<string, unknown>) => {
  if (!values) return key;
  return key.replace(/\{(\w+)\}/g, (_match, name: string) => String(values[name]));
}) as never;

const flight = {
  id: 'flight-1', carrier: 'AF', number: '6', departure_date: '2025-01-02',
  dep_ident: 'LFPG', dep_code: 'CDG', dep_name: 'Paris', dep_lat: 49, dep_lon: 2,
  arr_ident: 'KJFK', arr_code: 'JFK', arr_name: 'New York', arr_lat: 40, arr_lon: -74,
  seat: null, source: 'manual', created_at: 1, updated_at: 1, airline_name: null,
  aircraft_type: null, duration_min: null, departure_at: null, external_key: null, note: null,
  dep_terminal: null, dep_gate: null, dep_desk: null, arr_terminal: null, arr_gate: null, arr_belt: null,
};

const report = (values: Partial<FlightStatusReport> = {}): FlightStatusReport => ({
  provider: 'aerodatabox', number: 'AF 6', carrierIata: 'AF', carrierIcao: 'AFR', airline: 'Air France',
  status: 'scheduled', rawStatus: 'Expected',
  departure: { airport: 'LFPG', iata: 'CDG', name: 'Paris', terminal: null, gate: null, checkInDesk: null, baggageBelt: null,
    scheduledLocal: '10:00', estimatedLocal: null, gateTime: { scheduled: '2025-01-02T10:00:00Z', estimated: null, actual: null }, runwayTime: { scheduled: null, estimated: null, actual: null } },
  arrival: { airport: 'KJFK', iata: 'JFK', name: 'New York', terminal: null, gate: null, checkInDesk: null, baggageBelt: null,
    scheduledLocal: '12:00', estimatedLocal: null, gateTime: { scheduled: null, estimated: null, actual: null }, runwayTime: { scheduled: null, estimated: null, actual: null } },
  aircraft: null, delayMinutes: null, arrivalDelayMinutes: null, mayBeCancelled: false,
  updatedAt: '2025-01-02T08:00:00Z', fetchedAt: 1, ...values,
});

test('flight meta formats calendar countdowns and prioritizes estimated departure', () => {
  const now = new Date(2025, 0, 1, 9, 0);
  assert.equal(daysUntil('2025-01-02', now), 1);
  assert.equal(daysUntil('2025-01-01', now), 0);
  assert.equal(daysUntil('2024-12-31', now), -1);
  assert.equal(daysFromToday('2024-12-31', now), -1);
  assert.equal(countdownLabel(flight, undefined, now, t), 'flights.countdown.tomorrow');
  assert.equal(countdownLabel({ ...flight, departure_date: '2025-04-01' }, null, now, t), 'flights.countdown.months');

  const timed = report({ departure: { ...report().departure, gateTime: { scheduled: '2025-01-02T12:00:00Z', estimated: '2025-01-01T11:00:00Z', actual: null } } });
  assert.equal(departureInstantOf(flight, timed), Date.parse('2025-01-01T11:00:00Z'));
  assert.equal(countdownLabel(flight, timed, now, t), 'flights.countdown.hours');
  assert.equal(departureInstantOf(flight, report({ departure: { ...report().departure, gateTime: { scheduled: null, estimated: 'invalid', actual: null } } })), null);
  assert.equal(delayTone(null), 'onTime');
  assert.equal(delayTone(-1), 'early');
  assert.equal(delayTone(15), 'slight');
  assert.equal(delayTone(16), 'late');
  assert.equal(flightMetaAlpha('#123456', 0.5), '#12345680');
});

test('flight state suppresses stale scheduled statuses and preserves terminal states', () => {
  const now = new Date('2025-01-02T10:00:00Z');
  // Nobody confirmed it: about to leave, not gone.
  assert.deepEqual(flightState(flight, report(), now, t), { status: { tone: 'slight', label: 'phase.name.awaiting' }, countdown: null });
  assert.equal(flightState(flight, report(), new Date('2025-01-02T11:00:00Z'), t).status?.label, 'phase.name.assumed');
  // The last seconds before the departure still count down.
  assert.deepEqual(flightState(flight, report(), new Date('2025-01-02T09:59:50Z'), t), { status: null, countdown: 'flights.countdown.minutes' });

  const delayed = flightState(flight, report({ status: 'delayed', delayMinutes: 21 }), new Date('2025-01-02T08:00:00Z'), t);
  assert.equal(delayed.status?.tone, 'late');
  assert.equal(delayed.status?.label, 'flights.delayed');
  assert.ok(delayed.countdown);
  assert.equal(flightState(flight, report({ status: 'cancelled' }), now, t).countdown, null);
});

test('a flight whose day has passed is never announced for today', () => {
  const landed = { status: { tone: 'air', label: 'phase.name.assumedLanded' }, countdown: null };
  const later = new Date(2025, 0, 6, 18, 0);
  assert.deepEqual(flightState(flight, null, later, t), landed);
  const unknown = { scheduled: null, estimated: null, actual: null };
  const timeless = report({ status: 'unknown', departure: { ...report().departure, gateTime: unknown } });
  assert.deepEqual(flightState(flight, timeless, later, t), landed);
  assert.deepEqual(flightState(flight, report({ status: 'airborne' }), later, t), landed);
  assert.equal(flightState(flight, null, new Date(2025, 0, 2, 23, 0), t).countdown, 'flights.countdown.today');
});

test('flight look maps phases, trouble and delay boundaries', () => {
  assert.equal(phaseOf(null, '2000-01-01'), 'done');
  assert.equal(phaseOf(report({ status: 'airborne' }), '2025-01-02'), 'enRoute');
  assert.equal(phaseOf(report({ status: 'arrived' }), '2025-01-02'), 'done');
  assert.equal(phaseOf(report({ status: 'scheduled' }), '2000-01-01'), 'before');
  assert.equal(isTroubled(report({ status: 'cancelled' })), true);
  assert.equal(isTroubled(report({ status: 'scheduled', mayBeCancelled: true })), true);
  assert.equal(timeTone(report(), 15), 'slight');
  assert.equal(timeTone(report(), 16), 'late');
  assert.equal(timeTone(report(), -1), 'early');
  assert.deepEqual(statusSummary(report({ status: 'arrived', arrivalDelayMinutes: 20 }), t), { tone: 'late', label: 'status.values.arrived' });
  assert.equal(withAlpha('#123456aa', 0.5), '#12345680');
  assert.equal(withAlpha('#123456', 2), '#123456ff');
});

test('the phase box says what comes next, and only what is known', () => {
  const at = Date.parse('2025-01-02T10:00:00Z');
  const more = { leg: null, city: 'New York', countdown: 'demain', report: null };
  assert.deepEqual(phaseText({ kind: 'taxi', at: at + 20 * 60_000, next: 'takeoff' }, more, at, t), {
    tone: 'ground', icon: { ios: 'road.lanes', fallback: '⇥' }, title: 'phase.taxi', detail: 'phase.next.takeoff',
  });
  assert.equal(phaseText({ kind: 'taxi', at: at - 60_000, next: 'takeoff' }, more, at, t).detail, null);
  assert.equal(phaseText({ kind: 'airborne', at: null, next: null }, { ...more, leg: 'descent' }, at, t).title, 'phase.leg.descent');
  assert.equal(phaseText({ kind: 'airborne', at: null, next: null }, more, at, t).title, 'phase.name.airborne');
  assert.equal(terminalPlate('1'), 'T1');
  assert.equal(terminalPlate('2F'), 'T2F');
  assert.equal(terminalPlate('Main'), 'Main');
});
