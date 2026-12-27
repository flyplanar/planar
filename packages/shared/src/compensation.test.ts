import assert from 'node:assert/strict';
import { test } from 'node:test';
import { possibleCompensation, type DisruptedFlight } from './compensation.ts';

const flight = (values: Partial<DisruptedFlight>): DisruptedFlight => ({
  departure_date: '2026-12-13', from: 'FR', to: 'PT', airline: 'EZY', distanceM: 1_329_000, arrivalDelay: 200, cancelled: false, ...values,
});

test('compensation needs three hours of delay on arrival, or a cancellation', () => {
  assert.equal(possibleCompensation(flight({ arrivalDelay: 179 })), null);
  assert.equal(possibleCompensation(flight({ arrivalDelay: null })), null);
  assert.deepEqual(possibleCompensation(flight({ arrivalDelay: 180 })), { law: 'eu', amount: 250, currency: 'EUR' });
  assert.equal(possibleCompensation(flight({ arrivalDelay: 180, departure_date: '2027-10-23' })), null);
  assert.equal(possibleCompensation(flight({ arrivalDelay: 181, departure_date: '2027-10-23' }))?.amount, 250);
  assert.equal(possibleCompensation(flight({ arrivalDelay: null, cancelled: true }))?.amount, 250);
});

test('compensation follows the distance, and is halved for a long flight under four hours late', () => {
  assert.equal(possibleCompensation(flight({ distanceM: 1_500_000 }))?.amount, 250);
  assert.equal(possibleCompensation(flight({ distanceM: 1_500_100 }))?.amount, 400);
  const doha = { to: 'QA', airline: 'QTR', distanceM: 4_530_000 };
  assert.equal(possibleCompensation(flight({ ...doha, arrivalDelay: 200 }))?.amount, 300);
  assert.equal(possibleCompensation(flight({ ...doha, arrivalDelay: 240 }))?.amount, 600);
  assert.equal(possibleCompensation(flight({ ...doha, arrivalDelay: null, cancelled: true }))?.amount, 600);
  // Paris to Réunion stays inside the Union, however far.
  assert.equal(possibleCompensation(flight({ to: 'RE', distanceM: 9_300_000, arrivalDelay: 200 }))?.amount, 400);
});

test('compensation depends on where the flight leaves from and who operates it', () => {
  assert.equal(possibleCompensation(flight({ from: 'QA', to: 'FR', airline: 'QTR' })), null);
  assert.equal(possibleCompensation(flight({ from: 'JP', to: 'FR', airline: 'AFR', distanceM: 9_700_000, arrivalDelay: 300 }))?.amount, 600);
  assert.equal(possibleCompensation(flight({ from: 'JP', to: 'FR', airline: null })), null);
  assert.deepEqual(possibleCompensation(flight({ from: 'GB', to: 'FR', airline: 'BAW' })), { law: 'uk', amount: 220, currency: 'GBP' });
  assert.equal(possibleCompensation(flight({ from: 'CH', to: 'FR' }))?.law, 'eu');
  assert.equal(possibleCompensation(flight({ from: 'US', to: 'GB', airline: 'UAL', distanceM: 5_500_000 })), null);
  assert.equal(possibleCompensation(flight({ from: null })), null);
});
