import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ambiguousActiveIataCodes,
  applyBrands,
  parseAirlineBrands,
  primaryIcaoByIata,
  mergeAirlines,
  parseSoaringAirlines,
  parseWikidataAirlines,
  type AirlineRecord,
} from './airline-data.ts';

const soaringJson = [
  {
    icao: 'EZY',
    iata: 'U2',
    name: 'easyJet',
    slug: 'easyjet',
    branding: { primary_color: '#FF6600' },
    flag_carrier: true,
  },
  { icao: 'OLD', iata: 'OD', name: 'Old Airline', defunct: true, branding: { primary_color: '#fff' } },
  { icao: 'ZZZ', iata: 'OD', name: 'Zulu Air', branding: {} },
];

test('parseSoaringAirlines keeps codes, name, primary color, attribution and status', () => {
  const parsed = parseSoaringAirlines(soaringJson);
  assert.deepEqual(parsed[0], {
    icao: 'EZY',
    iata: 'U2',
    name: 'easyJet',
    color: '#FF6600',
    slug: 'easyjet',
    attribution: null,
    active: true,
    preferred: true,
    source: 'soaring-symbols',
  });
  assert.equal(parsed[1]?.active, false);
  assert.equal(parsed[2]?.color, null);
  assert.throws(() => parseSoaringAirlines({ airlines: [] }), /must be an array/);
});

test('parseWikidataAirlines normalizes valid codes and skips incomplete labels', () => {
  const parsed = parseWikidataAirlines({
    results: {
      bindings: [
        { icao: { value: 'afr' }, iata: { value: 'af' }, airlineLabel: { value: 'Air France' } },
        { icao: { value: 'TOO-LONG' }, iata: { value: 'ZZ' }, airlineLabel: { value: 'Invalid' } },
      ],
    },
  });
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0]?.icao, 'AFR');
  assert.equal(parsed[0]?.iata, 'AF');
  assert.equal(parsed[0]?.name, 'Air France');
  assert.equal(parsed[0]?.active, true);
});

test('mergeAirlines gives Soaring Symbols precedence for the whole ICAO record', () => {
  const soaring = parseSoaringAirlines(soaringJson);
  const wikidata = parseWikidataAirlines({
    results: {
      bindings: [
        { icao: { value: 'EZY' }, iata: { value: 'EZ' }, airlineLabel: { value: 'Easy Jet from Wikidata' } },
        { icao: { value: 'QTR' }, iata: { value: 'QR' }, airlineLabel: { value: 'Qatar Airways' } },
      ],
    },
  });
  const merged = mergeAirlines(soaring, wikidata);
  assert.equal(merged.filter((airline) => airline.icao === 'EZY').length, 1);
  assert.equal(merged.find((airline) => airline.icao === 'EZY')?.name, 'easyJet');
  assert.equal(merged.find((airline) => airline.icao === 'QTR')?.iata, 'QR');
});

test('ambiguous active IATA values retain reverse OACI mappings without IATA lookup eligibility', () => {
  const airlines: AirlineRecord[] = [
    { icao: 'AAA', iata: 'AA', name: 'Alpha Air', color: null, slug: null, attribution: null, active: true, preferred: false, source: 'wikidata' },
    { icao: 'BBB', iata: 'AA', name: 'Bravo Air', color: null, slug: null, attribution: null, active: true, preferred: false, source: 'wikidata' },
    { icao: 'OLD', iata: 'OD', name: 'Old Air', color: null, slug: null, attribution: null, active: false, preferred: false, source: 'soaring-symbols' },
    { icao: 'NEW', iata: 'OD', name: 'New Air', color: null, slug: null, attribution: null, active: true, preferred: true, source: 'soaring-symbols' },
  ];
  assert.deepEqual([...ambiguousActiveIataCodes(airlines)], ['AA']);
  assert.equal(airlines.find((airline) => airline.icao === 'OLD')?.iata, 'OD');
});

const airline = (icao: string, iata: string, name: string, extra: Partial<AirlineRecord> = {}): AirlineRecord => ({
  icao, iata, name, color: null, slug: null, attribution: null, active: true, preferred: false, source: 'wikidata', ...extra,
});

test('subsidiaries take the logo and colour of their brand', () => {
  const [easyJet, europe] = applyBrands(
    [airline('EZY', 'U2', 'easyJet', { slug: 'easyjet', color: '#FF6600' }), airline('EJU', 'EC', 'easyJet Europe')],
    { EJU: 'EZY' },
  );
  assert.equal(europe?.slug, easyJet?.slug);
  assert.equal(europe?.color, '#FF6600');
  assert.equal(europe?.iata, 'EC');
  assert.throws(() => applyBrands([airline('EJU', 'EC', 'easyJet Europe')], { EJU: 'EZY' }), /unknown brand/);
});

test('parseAirlineBrands refuses chains and bad codes', () => {
  assert.throws(() => parseAirlineBrands({ AAA: 'BBB', BBB: 'CCC' }), /itself a subsidiary/);
  assert.throws(() => parseAirlineBrands({ AAA: 'too long' }), /invalid entry/);
});

test('a shared IATA code means the passenger airline, or nothing when unclear', () => {
  const curated = { source: 'soaring-symbols' } as const;
  const primary = primaryIcaoByIata(
    [
      airline('DLH', 'LH', 'Lufthansa', curated), airline('GEC', 'LH', 'Lufthansa Cargo', curated),
      airline('EIN', 'EI', 'Aer Lingus', curated), airline('EAI', 'EI', 'Aer Lingus Regional'),
      airline('GTI', '5Y', 'Atlas Air', curated), airline('IOS', '5Y', 'Isles of Scilly Skybus'),
      airline('EJU', 'EC', 'easyJet Europe'), airline('TWN', 'EC', 'Avialeasing'),
      airline('AAA', 'ZZ', 'Alpha'), airline('BBB', 'ZZ', 'Bravo'),
    ],
    { EAI: 'EIN', EJU: 'EZY' },
  );
  assert.deepEqual([...primary], [['LH', 'DLH'], ['EI', 'EIN'], ['5Y', 'IOS'], ['EC', 'EJU']]);
});
