import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { FlightStatusReport } from './aerodatabox.ts';
import { arrivalInstant, connectionBetween, flightPhase, isFlightOver, type FlightLeg, type FlightTiming } from './flight-end.ts';

const T = (iso: string) => Date.parse(iso);
const triple = (scheduled: string | null, estimated: string | null = null, actual: string | null = null) => ({ scheduled, estimated, actual });

function report(status: FlightStatusReport['status'], arrival: { gate?: ReturnType<typeof triple>; runway?: ReturnType<typeof triple> } = {}): FlightStatusReport {
  const endpoint = {
    airport: 'LFMN', iata: 'NCE', name: null, terminal: null, gate: null, checkInDesk: null, baggageBelt: null,
    gateTime: triple(null), runwayTime: triple(null), scheduledLocal: null, estimatedLocal: null,
  };
  return {
    provider: 'aerodatabox', number: 'QR 56', carrierIata: 'QR', carrierIcao: 'QTR', airline: null, status, rawStatus: status,
    departure: endpoint,
    arrival: { ...endpoint, airport: 'OTHH', iata: 'DOH', gateTime: arrival.gate ?? triple(null), runwayTime: arrival.runway ?? triple(null) },
    aircraft: null, delayMinutes: null, arrivalDelayMinutes: null, mayBeCancelled: false, updatedAt: '', fetchedAt: 0,
  } as FlightStatusReport;
}

const today: FlightTiming = { departure_date: '2026-12-21', departure_at: null, duration_min: null };

test('a landed flight stays in progress for an hour after it lands', () => {
  const r = { ...report('arrived', { gate: triple('2026-12-21T21:00:00Z', '2026-12-21T21:10:00Z', '2026-12-21T21:10:00Z') }) };
  assert.equal(flightPhase(today, r, new Date(T('2026-12-21T22:00:00Z'))), 'current');
  assert.equal(flightPhase(today, r, new Date(T('2026-12-21T22:11:00Z'))), 'over');
  const noTime = { ...report('landed'), fetchedAt: T('2026-12-21T20:00:00Z') };
  assert.equal(isFlightOver(today, noTime, new Date(T('2026-12-21T20:30:00Z'))), false);
  assert.equal(isFlightOver(today, noTime, new Date(T('2026-12-21T21:01:00Z'))), true);
});

test('a flight is current from departure and over an hour after its best known arrival', () => {
  const r = report('scheduled', { gate: triple('2026-12-21T21:00:00Z', '2026-12-21T21:40:00Z') });
  const flight: FlightTiming = { ...today, departure_at: T('2026-12-21T15:00:00Z') };
  assert.equal(arrivalInstant(flight, r), T('2026-12-21T21:40:00Z'));
  assert.equal(flightPhase(flight, r, new Date(T('2026-12-21T14:00:00Z'))), 'upcoming');
  assert.equal(flightPhase(flight, r, new Date(T('2026-12-21T16:00:00Z'))), 'current');
  assert.equal(flightPhase(flight, r, new Date(T('2026-12-21T22:35:00Z'))), 'current');
  assert.equal(flightPhase(flight, r, new Date(T('2026-12-21T22:41:00Z'))), 'over');
});

test('an overnight flight from yesterday is not over before it lands', () => {
  const yesterday: FlightTiming = { departure_date: '2026-12-20', departure_at: T('2026-12-20T22:00:00Z'), duration_min: 600 };
  assert.equal(arrivalInstant(yesterday, null), T('2026-12-21T08:00:00Z'));
  assert.equal(isFlightOver(yesterday, null, new Date(T('2026-12-21T07:00:00Z'))), false);
  assert.equal(isFlightOver(yesterday, null, new Date(T('2026-12-21T09:01:00Z'))), true);
});

test('without any time a flight is over once its day has ended', () => {
  assert.equal(isFlightOver(today, null, new Date(2026, 11, 21, 23, 59)), false);
  assert.equal(isFlightOver(today, null, new Date(2026, 11, 22, 0, 1)), true);
  assert.equal(isFlightOver(today, report('scheduled'), new Date(2026, 11, 22, 0, 1)), true);
});

const leg = (dep: string, arr: string, date: string, departureAt: number | null = null, duration: number | null = null): FlightLeg => ({
  dep_ident: dep, arr_ident: arr, departure_date: date, departure_at: departureAt, duration_min: duration,
});

test('a flight leaving the arrival airport within a day is a connection, with its time on the ground', () => {
  const first = leg('LFMN', 'OTHH', '2026-12-21', T('2026-12-21T14:00:00Z'), 400);
  const next = leg('OTHH', 'VTBS', '2026-12-21', T('2026-12-21T22:15:00Z'), 380);
  assert.deepEqual(connectionBetween(first, null, next, null), { airport: 'OTHH', minutes: 95 });
  assert.equal(connectionBetween(first, null, leg('OTHH', 'VTBS', '2026-12-23', T('2026-12-23T22:15:00Z')), null), null);
  assert.equal(connectionBetween(first, null, leg('LFPG', 'VTBS', '2026-12-21', T('2026-12-21T22:15:00Z')), null), null);
});

test('a return to the origin is not a connection, and flights without times connect by date', () => {
  assert.equal(connectionBetween(leg('LFPG', 'LFMN', '2026-12-21'), null, leg('LFMN', 'LFPG', '2026-12-21'), null), null);
  assert.deepEqual(connectionBetween(leg('LFPG', 'LFMN', '2026-12-21'), null, leg('LFMN', 'LPPT', '2026-12-22'), null), { airport: 'LFMN', minutes: null });
  assert.equal(connectionBetween(leg('LFPG', 'LFMN', '2026-12-21'), null, leg('LFMN', 'LPPT', '2026-12-25'), null), null);
});

test('a delay that eats up a connection does not hide it', () => {
  const leg = (from: string, to: string, at: string): FlightLeg => ({ dep_ident: from, arr_ident: to, departure_date: '2026-12-21', departure_at: T(at), duration_min: 90 });
  const first = leg('LFPG', 'LFMN', '2026-12-21T09:00:00Z');
  const next = leg('LFMN', 'LPPT', '2026-12-21T11:30:00Z');
  const late = report('airborne', { gate: triple('2026-12-21T10:30:00Z', '2026-12-21T11:50:00Z') });
  assert.deepEqual(connectionBetween(first, late, next, null), { airport: 'LFMN', minutes: -20 });
  // Never a connection: the second flight was planned before the first one lands.
  assert.equal(connectionBetween(first, null, leg('LFMN', 'LPPT', '2026-12-21T08:00:00Z'), null), null);
});
