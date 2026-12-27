import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FlightStatusReport } from '@planar/shared';
import { flightChanges, type StoredReport } from './changes.ts';

const report = (status: string, delay: number | null, gate: string | null = null, arrivalDelay: number | null = null) =>
  ({
    status,
    delayMinutes: delay,
    arrivalDelayMinutes: arrivalDelay,
    departure: { gate, terminal: null, estimatedLocal: '16:10', scheduledLocal: '15:55' },
    arrival: { gate: null, terminal: null, estimatedLocal: null, scheduledLocal: '23:02' },
  }) as unknown as FlightStatusReport;
const kinds = (previous: StoredReport | null, next: FlightStatusReport) => flightChanges(previous, next).changes.map((c) => c.kind);

test('the first answer is a starting point, not a change', () => {
  assert.deepEqual(flightChanges(null, report('delayed', 40)), { changes: [], told: { departure: 40, arrival: 0 } });
});

test('a delay growing little by little is told once it matters', () => {
  let stored: StoredReport = report('scheduled', 0);
  const heard: string[] = [];
  for (const delay of [4, 8, 12, 16, 20]) {
    const next = report('scheduled', delay);
    const { changes, told } = flightChanges(stored, next);
    heard.push(...changes.map((c) => `${c.kind} ${'minutes' in c ? c.minutes : ''}`));
    stored = { ...next, told };
  }
  assert.deepEqual(heard, ['delay 12']);
  assert.deepEqual(kinds(stored, report('on_time', 0)), ['onTime']);
});

test('a missing estimate or an early flight says nothing', () => {
  assert.deepEqual(kinds(report('delayed', 30), report('scheduled', null)), []);
  assert.deepEqual(kinds(report('scheduled', 0), report('scheduled', -20)), []);
});

test('a new gate is told, not one that disappears, nor one after departure', () => {
  assert.deepEqual(kinds(report('scheduled', 0), report('scheduled', 0, 'A12')), ['gate']);
  assert.deepEqual(kinds(report('scheduled', 0, 'A12'), report('scheduled', 0)), []);
  assert.deepEqual(kinds(report('boarding', 0, 'A12'), report('airborne', 0, 'A14')), []);
});

test('a gate that comes back after a gap is not told twice', () => {
  let stored: StoredReport | null = null;
  const heard: string[] = [];
  for (const gate of ['A12', null, 'A12', null, 'A14']) {
    const next = report('scheduled', 0, gate);
    const { changes, told } = flightChanges(stored, next);
    heard.push(...changes.map((c) => ('value' in c ? c.value : c.kind)));
    stored = { ...next, told };
  }
  assert.deepEqual(heard, ['A14']);
});

test('in the air only the arrival counts, and nothing after landing', () => {
  assert.deepEqual(kinds(report('departed', 0, null, 0), report('airborne', 60, null, 25)), ['delay']);
  assert.deepEqual(kinds(report('airborne', 0, null, 0), report('landed', 60, null, 60)), []);
});
