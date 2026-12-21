import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DESNZ_2026_FACTORS,
  DESNZ_UPLIFT_PCT,
  emissionCategory,
  estimateFlightEmissions,
  totalEmissions,
} from './emissions.ts';

const approx = (actual: number, expected: number, tol = 1e-6) => {
  assert.ok(Math.abs(actual - expected) <= tol, `expected ${actual} ≈ ${expected} (±${tol})`);
};

test('emissionCategory picks official DESNZ 2026 buckets', () => {
  assert.equal(emissionCategory(500, 'GB', 'GB'), 'domestic');
  assert.equal(emissionCategory(4_000, 'GB', 'GB'), 'long-haul');
  assert.equal(emissionCategory(340, 'GB', 'FR'), 'short-haul');
  assert.equal(emissionCategory(5_840, 'GB', 'US'), 'long-haul');
  assert.equal(emissionCategory(685, 'FR', 'FR'), 'international');
  assert.equal(emissionCategory(5_837, 'FR', 'US'), 'international');
  assert.equal(emissionCategory(1_000, null, null), 'international');
  assert.equal(emissionCategory(500, ' gb ', 'gb'), 'domestic');
});

test('estimateFlightEmissions applies factor without double uplift', () => {
  const cdgJfk = estimateFlightEmissions({
    distanceM: 5_837_000,
    distanceBasis: 'great-circle',
    departureCountry: 'FR',
    arrivalCountry: 'US',
  });
  assert.equal(cdgJfk.category, 'international');
  assert.equal(cdgJfk.distanceBasis, 'great-circle');
  assert.equal(cdgJfk.includesUpliftPct, DESNZ_UPLIFT_PCT);
  approx(cdgJfk.co2eKg, 5_837 * 0.08420);
  approx(cdgJfk.co2eWithRfKg, 5_837 * 0.14253);
  assert.ok(cdgJfk.rfRatio > 1.68 && cdgJfk.rfRatio < 1.71);
});

test('estimateFlightEmissions handles UK domestic, short-haul and long-haul', () => {
  const lhrEdi = estimateFlightEmissions({ distanceM: 534_000, departureCountry: 'GB', arrivalCountry: 'GB' });
  approx(lhrEdi.co2eKg, 534 * DESNZ_2026_FACTORS.domestic.withoutRf.value);
  approx(lhrEdi.co2eWithRfKg, 534 * DESNZ_2026_FACTORS.domestic.withRf.value);

  const lhrCdg = estimateFlightEmissions({ distanceM: 344_000, departureCountry: 'GB', arrivalCountry: 'FR' });
  approx(lhrCdg.co2eKg, 344 * DESNZ_2026_FACTORS['short-haul'].withoutRf.value);
  approx(lhrCdg.co2eWithRfKg, 344 * DESNZ_2026_FACTORS['short-haul'].withRf.value);

  const lhrJfk = estimateFlightEmissions({ distanceM: 5_540_000, departureCountry: 'GB', arrivalCountry: 'US' });
  approx(lhrJfk.co2eKg, 5_540 * DESNZ_2026_FACTORS['long-haul'].withoutRf.value);
  approx(lhrJfk.co2eWithRfKg, 5_540 * DESNZ_2026_FACTORS['long-haul'].withRf.value);
});

test('estimateFlightEmissions clamps invalid or negative distances to zero', () => {
  const neg = estimateFlightEmissions({ distanceM: -500, distanceBasis: 'recorded-track' });
  assert.equal(neg.distanceKm, 0);
  assert.equal(neg.co2eKg, 0);
  assert.equal(neg.co2eWithRfKg, 0);
  assert.equal(neg.distanceBasis, 'recorded-track');

  const nan = estimateFlightEmissions({ distanceM: Number.NaN });
  assert.equal(nan.co2eKg, 0);
  assert.equal(nan.co2eWithRfKg, 0);
});

test('totalEmissions sums flights cleanly', () => {
  const a = estimateFlightEmissions({ distanceM: 1_000_000, departureCountry: 'FR', arrivalCountry: 'DE' });
  const b = estimateFlightEmissions({ distanceM: 500_000, departureCountry: 'GB', arrivalCountry: 'GB' });
  const total = totalEmissions([a, b]);
  approx(total.distanceKm, 1_500);
  approx(total.co2eKg, a.co2eKg + b.co2eKg);
  approx(total.co2eWithRfKg, a.co2eWithRfKg + b.co2eWithRfKg);
});
