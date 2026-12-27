import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeBadges, yearRecap, yearsWithFlights, type LoggedFlight } from './achievements.ts';

const f = (i: number, o: Partial<LoggedFlight> = {}): LoggedFlight => ({
  startedAt: Date.UTC(2026, 0, 1) + i * 86_400_000,
  year: 2026,
  localHour: 10,
  distanceM: 700_000,
  airborneS: 3600,
  maxAltitudeM: 11_000,
  timeDilationS: 5e-9,
  from: 'CDG',
  to: 'NCE',
  ...o,
});

const byId = (flights: LoggedFlight[]) => Object.fromEntries(computeBadges(flights).map((b) => [b.id, b]));

test('no flights: nothing earned, zero progress', () => {
  const b = byId([]);
  assert.equal(b['first-flight']!.earnedAt, null);
  assert.equal(b['first-flight']!.progress, 0);
});

test('badges are dated with the flight that crossed the threshold, in chronological order', () => {
  const flights = Array.from({ length: 12 }, (_, i) => f(11 - i)); // given newest first
  const b = byId(flights);
  assert.equal(b['first-flight']!.earnedAt, f(0).startedAt);
  assert.equal(b['flights-10']!.earnedAt, f(9).startedAt);
  assert.equal(b['flights-25']!.earnedAt, null);
  assert.equal(b['flights-25']!.progress, 12 / 25);
  assert.equal(b['long-haul']!.earnedAt, null);
  assert.equal(b['airports-10']!.value, 2);
});

test('single-flight records, night flights and totals', () => {
  const b = byId([
    f(0, { distanceM: 13_000_000, airborneS: 13 * 3600, maxAltitudeM: 12_500, localHour: 1, from: 'SIN', to: 'JFK' }),
    f(1, { distanceM: 30_000_000 }),
  ]);
  for (const id of ['long-haul', 'ultra-long-haul', 'marathon', 'high-flyer', 'night-owl'] as const) {
    assert.equal(b[id]!.earnedAt, f(0).startedAt, id);
  }
  assert.equal(b['around-the-world']!.earnedAt, f(1).startedAt);
  assert.equal(b['to-the-moon']!.earnedAt, null);
  assert.equal(b['airports-10']!.value, 4);
});

test('yearRecap groups by year, finds the top route and the badges earned that year', () => {
  const flights = [
    f(0, { year: 2025, from: 'CDG', to: 'JFK', distanceM: 5_800_000 }),
    f(1, { from: 'CDG', to: 'NCE' }),
    f(2, { from: 'NCE', to: 'CDG' }),
    f(3, { from: 'CDG', to: 'LHR', distanceM: 350_000 }),
  ];
  assert.deepEqual(yearsWithFlights(flights), [2026, 2025]);
  const r = yearRecap(flights, 2026);
  assert.equal(r.flights, 3);
  assert.equal(r.airports, 3);
  assert.deepEqual(r.topRoute, { route: 'CDG–NCE', count: 2 });
  assert.equal(r.longest?.startedAt, f(1).startedAt);
  assert.ok(!r.badges.includes('first-flight'), 'earned in 2025');
  assert.ok(yearRecap(flights, 2025).badges.includes('long-haul'));
  assert.equal(yearRecap(flights, 2024).flights, 0);
});

test('year recap counts companies, aircraft, countries, night flights and favorite airport', () => {
  const recap = yearRecap([
    f(0, { airline: 'Air Planar', aircraftType: 'A320', departureCountry: 'FR', arrivalCountry: 'US', countriesFlown: ['CA'], localHour: 23, distanceM: 500_000 }),
    f(1, { airline: 'Air Planar', aircraftType: 'B738', departureCountry: 'US', arrivalCountry: 'FR', localHour: 5, distanceM: 300_000 }),
  ], 2026);
  assert.equal(recap.countriesFlown, 3);
  assert.equal(recap.countriesVisited, 2);
  assert.equal(recap.nightFlights, 1);
  assert.deepEqual(recap.companies, ['Air Planar']);
  assert.deepEqual(recap.aircraftTypes, ['737-800', 'A320ceo']);
  assert.equal(recap.shortest?.distanceM, 300_000);
  assert.deepEqual(recap.favoriteAirport, { code: 'CDG', count: 2 });
});

test('favourites: aircraft, registration, airline, seats and busiest days', () => {
  const recap = yearRecap(
    [
      f(0, { date: '2026-01-01', aircraftType: 'Airbus A320', registration: 'OE-IVT', airline: 'easyJet', seat: '12A' }),
      f(1, { date: '2026-01-02', aircraftType: 'A20N', registration: 'G-TTSE', airline: 'easyJet', seat: '3C' }),
      f(2, { date: '2026-01-02', aircraftType: 'Airbus A320 NEO', registration: 'oe-ivt', airline: 'KLM', seat: '9F' }),
      f(3, { date: '2026-02-05', aircraftType: null, seat: null }),
    ],
    2026,
  );
  assert.deepEqual(recap.topAircraft, { name: 'A320neo', count: 2 });
  assert.deepEqual(recap.topRegistration, { name: 'OE-IVT', count: 2, aircraft: 'A320neo' });
  assert.equal(recap.registrations, 2);
  assert.deepEqual(recap.topAirline, { name: 'easyJet', count: 2 });
  assert.deepEqual(recap.seats, { window: 2, middle: 0, aisle: 1 });
  assert.deepEqual(recap.busiestDay, { name: '2026-01-02', count: 2 });
  assert.deepEqual(recap.busiestMonth, { name: '2026-01', count: 3 });
  assert.deepEqual(recap.aircraftTypes, ['A320ceo', 'A320neo']);
});

test('no favourite is made up without data', () => {
  const recap = yearRecap([f(0)], 2026);
  assert.equal(recap.topAircraft, null);
  assert.equal(recap.topRegistration, null);
  assert.equal(recap.seats, null);
  assert.equal(recap.busiestDay, null);
});
