import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BcbpError, boardingPassTextFromPassJson, looksLikeBoardingPass, parseBoardingPass, resolveJulianDay } from './bcbp.ts';

const pad = (s: string, n: number) => s.padEnd(n, ' ').slice(0, n);
const hex = (n: number) => n.toString(16).toUpperCase().padStart(2, '0');

function leg(o: { pnr: string; from: string; to: string; carrier: string; flight: string; day: string; cls: string; seat: string; seq: string }, conditional = '') {
  return (
    pad(o.pnr, 7) + o.from + o.to + pad(o.carrier, 3) + pad(o.flight, 5) + o.day + o.cls + pad(o.seat, 4) + pad(o.seq, 5) + '1' + hex(conditional.length) + conditional
  );
}

const header = (legs: number, name: string) => `M${legs}${pad(name, 20)}E`;

test('minimal one-leg pass (IATA example layout)', () => {
  const raw = header(1, 'DESMARAIS/LUC') + leg({ pnr: 'ABC123', from: 'YUL', to: 'FRA', carrier: 'AC', flight: '0834', day: '326', cls: 'J', seat: '001A', seq: '0025' });
  assert.equal(raw.length, 60);
  assert.ok(looksLikeBoardingPass(raw));
  const bp = parseBoardingPass(raw, new Date(2026, 10, 20));
  assert.equal(bp.passengerName, 'DESMARAIS/LUC');
  assert.equal(bp.eTicket, true);
  assert.deepEqual(
    { ...bp.legs[0], marketingCarrier: undefined, frequentFlyer: undefined },
    {
      pnr: 'ABC123',
      from: 'YUL',
      to: 'FRA',
      carrier: 'AC',
      flightNumber: '834',
      julianDay: 326,
      date: '2026-11-22',
      compartment: 'J',
      seat: '1A',
      sequence: '0025',
      marketingCarrier: undefined,
      frequentFlyer: undefined,
    },
  );
});

test('version block, frequent flyer and a second leg', () => {
  const unique = '1' + 'W' + 'W' + '6354' + 'B' + 'AF ' + pad('', 13);
  const repeated1 = '057' + pad('5551234567', 10) + '0' + ' ' + 'AF ' + 'AF ' + pad('1234567890', 16);
  const cond1 = '>6' + hex(unique.length) + unique + hex(repeated1.length) + repeated1 + 'AIRLINE-PRIVATE';
  const repeated2 = '057' + pad('5551234567', 10) + '0' + ' ' + 'KL ';
  const raw =
    header(2, 'DOE/JANE MS') +
    leg({ pnr: 'XYZ9KL', from: 'NCE', to: 'CDG', carrier: 'AF', flight: '7701', day: '355', cls: 'Y', seat: '023C', seq: '0101' }, cond1) +
    leg({ pnr: 'XYZ9KL', from: 'CDG', to: 'JFK', carrier: 'AF', flight: '0006', day: '355', cls: 'Y', seat: '041K', seq: '0099' }, hex(repeated2.length) + repeated2) +
    '^164GIWVC5EH7JNT684FVNJ91W2QA4DVN5J8K4F0L0GEQ3DF5TGBN8709HKT5D3DW3GBHFCVHMY7J5T6HFR41W2QA4DVN5J8K4F0L0GE';
  const bp = parseBoardingPass(raw, new Date(2026, 11, 20));
  assert.equal(bp.version, 6);
  // Issued on day 354 of a year ending in 6: 2026.
  assert.equal(bp.legs.length, 2);
  assert.equal(bp.legs[0]!.date, '2026-12-21');
  assert.equal(bp.legs[0]!.seat, '23C');
  assert.deepEqual(bp.legs[0]!.frequentFlyer, { airline: 'AF', number: '1234567890' });
  assert.equal(bp.legs[0]!.marketingCarrier, 'AF');
  assert.equal(bp.legs[1]!.from, 'CDG');
  assert.equal(bp.legs[1]!.flightNumber, '6');
  assert.equal(bp.legs[1]!.marketingCarrier, 'KL');
  assert.equal(bp.legs[1]!.frequentFlyer, null);
});

test('year resolution prefers the past, within a month ahead', () => {
  assert.equal(resolveJulianDay(2, new Date(2026, 11, 30)), '2027-01-02');
  assert.equal(resolveJulianDay(364, new Date(2027, 0, 3)), '2026-12-30');
  assert.equal(resolveJulianDay(60, new Date(2028, 1, 1)), '2028-02-29');
  // An old pass logged in December is from April of this year, not next year.
  assert.equal(resolveJulianDay(100, new Date(2026, 11, 20)), '2026-04-10');
  // With the date of issue (2024, day 350), a flight on day 5 is in January 2025.
  assert.equal(resolveJulianDay(5, new Date(2026, 11, 20), { yearDigit: 4, day: 350 }), '2025-01-05');
  // Day 366 only exists in leap years: the latest one not in the future.
  assert.equal(resolveJulianDay(366, new Date(2028, 5, 1)), '2024-12-31');
  assert.equal(resolveJulianDay(366, new Date(2029, 0, 1)), '2028-12-31');
  assert.throws(() => resolveJulianDay(400, new Date(2026, 5, 1)), BcbpError);
});

test('rejects malformed data', () => {
  assert.throws(() => parseBoardingPass('hello'), BcbpError);
  assert.throws(() => parseBoardingPass('M1' + pad('A/B', 20) + 'E' + 'ABC123 YULFRAAC 0834 326J001A0025 1'), BcbpError);
  assert.throws(() => parseBoardingPass(header(1, 'A/B') + leg({ pnr: 'X', from: 'yul', to: 'FRA', carrier: 'AC', flight: '1', day: '001', cls: 'Y', seat: '', seq: '' })), BcbpError);
  assert.throws(() => parseBoardingPass(header(1, 'A/B') + leg({ pnr: 'X', from: 'YUL', to: 'FRA', carrier: 'AC', flight: '1', day: '400', cls: 'Y', seat: '', seq: '' })), BcbpError);
  assert.equal(looksLikeBoardingPass('https://example.com'), false);
});

test('seat and flight number edge cases', () => {
  const bp = parseBoardingPass(header(1, 'A/B') + leg({ pnr: 'X', from: 'LHR', to: 'DUB', carrier: 'EI', flight: '0155A', day: '010', cls: 'Y', seat: 'INF', seq: '' }), new Date(2026, 0, 1));
  assert.equal(bp.legs[0]!.flightNumber, '155A');
  assert.equal(bp.legs[0]!.seat, 'INF');
  assert.equal(bp.legs[0]!.sequence, null);
});

test('boardingPassTextFromPassJson reads barcodes and the legacy barcode field', () => {
  const raw = header(1, 'A/B') + leg({ pnr: 'X', from: 'LHR', to: 'DUB', carrier: 'EI', flight: '155', day: '010', cls: 'Y', seat: '1A', seq: '' });
  assert.equal(boardingPassTextFromPassJson({ barcodes: [{ message: 'nope' }, { message: raw, format: 'PKBarcodeFormatPDF417' }] }), raw);
  assert.equal(boardingPassTextFromPassJson({ barcode: { message: raw } }), raw);
  assert.equal(boardingPassTextFromPassJson({ barcodes: [] }), null);
  assert.equal(boardingPassTextFromPassJson(null), null);
});

test('optional data that does not follow the layout is ignored', () => {
  const trimmed = header(1, 'A/B') + leg({ pnr: 'X', from: 'LHR', to: 'DUB', carrier: 'EI', flight: '155', day: '010', cls: 'Y', seat: '1A', seq: '' }, '0AXYZ').slice(0, -0 || undefined);
  // Conditional size says 0x0A but only private, non-hex text follows (and it is cut short).
  const bp = parseBoardingPass(trimmed.replace(/0A0AXYZ$/, '0AXYZ123'), new Date(2026, 0, 1));
  assert.equal(bp.legs[0]!.to, 'DUB');
  assert.equal(bp.legs[0]!.marketingCarrier, null);
});
