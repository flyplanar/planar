import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchAirportName } from './airport-name.ts';

const airports = [
  'London Gatwick Airport', 'London Heathrow Airport', 'Geneva International Airport', "Nice-Côte d'Azur Airport",
  'Portland International Airport', 'Portland International Jetport', 'Portland Airport', 'Birmingham Airport',
  'Birmingham-Shuttlesworth International Airport', 'Mineta San Jose International Airport', 'Adolfo Suárez Madrid–Barajas Airport',
].map((name) => ({ name, scheduled: true }));
const find = (name: string) => matchAirportName(name, airports)?.name ?? null;

test('finds an airport despite accents, punctuation and "Intl."', () => {
  assert.equal(find('Geneva Intl.'), 'Geneva International Airport');
  assert.equal(find('Nice Cote d’Azur Airport'), "Nice-Côte d'Azur Airport");
  assert.equal(find('Adolfo Suarez Madrid-Barajas Airport'), 'Adolfo Suárez Madrid–Barajas Airport');
});

test('prefers the exact name to a longer one', () => {
  assert.equal(find('Birmingham Airport'), 'Birmingham Airport');
  assert.equal(find('Portland Intl. Airport'), 'Portland International Airport');
  assert.equal(find('Portland Airport'), 'Portland Airport');
  assert.equal(find('San Jose International Airport'), 'Mineta San Jose International Airport');
});

test('does not guess between several airports', () => {
  assert.equal(find('London Airport'), null);
  assert.equal(find('International Airport'), null);
  assert.equal(matchAirportName('Alexandria Intl.', [{ name: 'Alexandria International Airport', scheduled: true }, { name: 'Alexandria International Airport', scheduled: true }]), null);
  assert.deepEqual(matchAirportName('Vigo', [{ name: 'Vigo Airport', scheduled: false }, { name: 'Vigo Airport', scheduled: true }]), { name: 'Vigo Airport', scheduled: true });
});
