import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FlightStatusReport } from './aerodatabox.ts';
import { leavePlan } from './leave-time.ts';

const noon = Date.parse('2027-01-03T12:00:00Z');
const flight = { departure_date: '2027-01-03', departure_at: noon, duration_min: 120 };
const report = (estimated: string | null) =>
  ({ departure: { gateTime: { scheduled: '2027-01-03T12:00:00Z', estimated, actual: null } } }) as unknown as FlightStatusReport;

test('leaving for the airport counts back from the departure', () => {
  assert.deepEqual(leavePlan(flight, null, 35, 120), { leaveAt: Date.parse('2027-01-03T09:25:00Z'), arriveAt: Date.parse('2027-01-03T10:00:00Z'), delayMin: 0 });
  assert.equal(leavePlan({ ...flight, departure_at: null }, null, 35, 120), null);
});

test('a delay moves the time to leave', () => {
  const plan = leavePlan(flight, report('2027-01-03T13:10:00Z'), 35, 120);
  assert.equal(plan?.delayMin, 70);
  assert.equal(plan?.leaveAt, Date.parse('2027-01-03T10:35:00Z'));
});
