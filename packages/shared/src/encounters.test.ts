import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encounterBetween, type EncounterLeg } from './encounters.ts';

const at = (time: string) => Date.parse(`2027-01-03T${time}:00Z`);
const leg = (id: string, dep: string, arr: string, departure: string | null, minutes: number | null, extra: Partial<EncounterLeg> = {}): EncounterLeg => ({
  id, dep_ident: dep, arr_ident: arr, departure_date: '2027-01-03', departure_at: departure ? at(departure) : null, duration_min: minutes, airline: 'EZY', number: '1', ...extra,
});

test('two people on the same flight are found even without times', () => {
  const mine = leg('a', 'LFMN', 'LPPR', null, null);
  assert.equal(encounterBetween(mine, null, leg('b', 'LFMN', 'LPPR', null, null), null)?.kind, 'flight');
  assert.equal(encounterBetween(mine, null, leg('b', 'LFMN', 'LPPR', null, null, { departure_date: '2027-01-04' }), null), null);
  assert.equal(encounterBetween(mine, null, leg('b', 'LFMN', 'LPPR', null, null, { number: '2' }), null)?.kind, 'airport');
  assert.equal(encounterBetween(mine, null, leg('b', 'LFMN', 'LPPR', null, null, { airline: null }), null)?.kind, 'airport');
});

test('two people cross in an airport when their stays overlap', () => {
  const mine = leg('a', 'LFMN', 'LPPR', '12:00', 120);
  // Lands in Nice at 10:00: gone at 11:00, while I am there from 9:30.
  assert.deepEqual(encounterBetween(mine, null, leg('b', 'LFPG', 'LFMN', '08:30', 90, { number: '7' }), null), {
    kind: 'airport', friendFlightId: 'b', airport: 'LFMN', timed: true,
  });
  assert.equal(encounterBetween(mine, null, leg('b', 'LFPG', 'LFMN', '05:00', 90, { number: '7' }), null), null);
  // Both land in Porto, half an hour apart.
  assert.equal(encounterBetween(mine, null, leg('b', 'EGLL', 'LPPR', '12:30', 120, { number: '7' }), null)?.airport, 'LPPR');
  assert.equal(encounterBetween(mine, null, leg('b', 'EGLL', 'EHAM', '12:30', 60, { number: '7' }), null), null);
});

test('a known time on one side only makes it the same day', () => {
  assert.deepEqual(encounterBetween(leg('a', 'LFMN', 'LPPR', '12:00', 120), null, leg('b', 'LFMN', 'EGLL', null, null, { number: '7' }), null), {
    kind: 'airport', friendFlightId: 'b', airport: 'LFMN', timed: false,
  });
});
