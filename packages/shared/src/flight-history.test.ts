import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FlightStatusReport } from './aerodatabox.ts';
import { flightRecordOf, historyProviders, recordedDelay, unclosedRecordOf } from './flight-history.ts';
import { inboundImpact } from './inbound.ts';

const time = (scheduled: string | null, actual: string | null = null, estimated: string | null = null) => ({ scheduled, estimated, actual });
const none = time(null);
const report = (over: Record<string, unknown>) => ({
  status: 'arrived',
  departure: { gateTime: time('2026-06-10T08:00:00Z', '2026-06-10T08:20:00Z'), runwayTime: none },
  arrival: { gateTime: time('2026-06-10T09:30:00Z', '2026-06-10T09:55:00Z'), runwayTime: none },
  ...over,
}) as unknown as FlightStatusReport;

test('keeps the real times and the delay on arrival', () => {
  const record = flightRecordOf(report({}))!;
  assert.equal(recordedDelay(record), 25);
  assert.equal(record.dep_actual_at, Date.parse('2026-06-10T08:20:00Z'));
});

test('falls back to the departure delay, and to nothing', () => {
  const noArrival = flightRecordOf(report({ arrival: { gateTime: none, runwayTime: none } }))!;
  assert.equal(recordedDelay(noArrival), 20);
  assert.equal(flightRecordOf(report({ status: 'airborne' })), null);
  assert.equal(recordedDelay({ dep_scheduled_at: 0, dep_actual_at: null, arr_scheduled_at: 0, arr_actual_at: 90 * 3_600_000 }), null);
});

test('an arrival at the gate before the touchdown is not believed', () => {
  const landed = report({ arrival: { gateTime: time('2026-12-18T23:05:00Z', '2026-12-18T23:05:00Z'), runwayTime: time(null, '2026-12-19T00:22:00Z') } });
  assert.equal(recordedDelay(flightRecordOf(landed)!), 77);
});

test('a flight never closed keeps the last times announced', () => {
  const left = (estimated: string) =>
    report({
      status: 'departed',
      departure: { gateTime: time('2026-12-13T18:40:00Z', '2026-12-13T20:20:00Z'), runwayTime: none },
      arrival: { gateTime: time('2026-12-13T19:45:00Z', null, estimated), runwayTime: none },
    });
  assert.equal(flightRecordOf(left('2026-12-13T21:49:00Z')), null);
  assert.equal(recordedDelay(unclosedRecordOf(left('2026-12-13T21:49:00Z'))!), 124);
  assert.equal(recordedDelay(unclosedRecordOf(left('2026-12-13T19:45:00Z'))!), 100);
  assert.equal(unclosedRecordOf(report({ status: 'scheduled' })), null);
});

const next = (delayMinutes: number | null) => ({ delayMinutes, departure: { gateTime: time('2026-06-10T12:00:00Z') } }) as unknown as FlightStatusReport;
const inbound = (scheduled: string, estimated: string) => ({ arrivalDelayMinutes: null, arrival: { gateTime: time(scheduled, null, estimated), runwayTime: none } }) as unknown as FlightStatusReport;

test('a late previous flight explains a delay, or announces one', () => {
  const late = inbound('2026-06-10T11:10:00Z', '2026-06-10T11:50:00Z');
  assert.deepEqual(inboundImpact(late, next(30)), { groundMin: 10, lateMin: 40, kind: 'late', earliestDeparture: Date.parse('2026-06-10T12:30:00Z') });
  assert.equal(inboundImpact(late, next(0))!.kind, 'risk');
});

test('an aircraft with time to spare explains nothing', () => {
  const impact = inboundImpact(inbound('2026-06-10T09:00:00Z', '2026-06-10T09:30:00Z'), next(30))!;
  assert.equal(impact.kind, 'fine');
  assert.equal(impact.earliestDeparture, null);
});

test('past flights: the provider that still reaches them', () => {
  const both = ['aerodatabox', 'flightaware'] as const;
  assert.deepEqual(historyProviders('aerodatabox', both, 3), ['flightaware', 'aerodatabox']);
  assert.deepEqual(historyProviders('aerodatabox', both, 100), ['aerodatabox', 'flightaware']);
  assert.deepEqual(historyProviders('aerodatabox', both, 900), ['flightaware']);
  assert.deepEqual(historyProviders('aerodatabox', ['aerodatabox'], 900), []);
  assert.deepEqual(historyProviders('airlabs', ['airlabs'], 5), []);
});
