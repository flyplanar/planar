import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CSV_COLUMNS, trackToCsv } from './export.ts';
import { CsvTrackError, parseCsvTrack } from './csv-import.ts';
import { MAX_IMPORTED_RAW_RECORDS } from './import-text.ts';
import type { TrackPoint } from './model.ts';

const point = (index: number): TrackPoint => ({
  t: Date.UTC(2026, 11, 20, 10) + index * 1000,
  lat: 49 + index * 0.001,
  lon: 2 + index * 0.001,
  altGnssM: 3048 + index,
  groundSpeedMps: 60 + index,
  trackDeg: 90,
  verticalSpeedMps: 1.5,
  pressureHpa: 1013.25,
  horizontalAccuracyM: 5,
  source: 'gnss',
  phase: 'cruise',
});

test('imports Planar CSV with ISO timestamps and metric columns', () => {
  assert.equal(CSV_COLUMNS[0], 'time');
  const parsed = parseCsvTrack(trackToCsv([point(0), point(1)]));
  assert.equal(parsed.points.length, 2);
  assert.equal(parsed.points[0]!.t, point(0).t);
  assert.equal(parsed.points[1]!.altGnssM, point(1).altGnssM);
  assert.equal(parsed.points[0]!.groundSpeedMps, point(0).groundSpeedMps);
  assert.equal(parsed.points[0]!.pressureHpa, point(0).pressureHpa);
  assert.equal(parsed.points[0]!.source, 'imported');
});

test('imports ForeFlight-style epoch seconds, feet and knots', () => {
  const start = Date.UTC(2026, 11, 20, 10) / 1000;
  const csv = `Exported by,"ForeFlight, Web"\r\nTimestamp,Latitude,Longitude,Altitude,Course,Speed,Horizontal Error\r\n${start},49,2,10000,270,120,5\r\n${start + 10},49.01,2.01,11000,275,125,4\r\n`;
  const parsed = parseCsvTrack(csv);
  assert.equal(parsed.points.length, 2);
  assert.equal(parsed.points[0]!.t, start * 1000);
  assert.ok(Math.abs(parsed.points[0]!.altGnssM! - 3048) < 1e-8);
  assert.ok(Math.abs(parsed.points[0]!.groundSpeedMps! - 120 * 0.514444) < 1e-8);
  assert.equal(parsed.points[0]!.trackDeg, 270);
  assert.equal(parsed.points[0]!.horizontalAccuracyM, 5);
});

test('detects semicolon-separated decimal-comma CSV and sorts duplicate timestamps', () => {
  const csv = `time;latitude;longitude;altitude m;ground speed mps\n2026-12-20T10:00:02Z;49,02;2,02;100;20\n2026-12-20T10:00:00Z;49,00;2,00;90;18\n2026-12-20T10:00:02Z;49,03;2,03;101;21\n`;
  const parsed = parseCsvTrack(csv);
  assert.equal(parsed.points.length, 2);
  assert.equal(parsed.points[0]!.lat, 49);
  assert.equal(parsed.points[1]!.lat, 49.02);
  assert.equal(parsed.points[0]!.groundSpeedMps, 18);
});

test('rejects CSV without track columns or timestamped points', () => {
  assert.throws(() => parseCsvTrack('callsign,airport\nABC,LFPG\n'), CsvTrackError);
  assert.throws(() => parseCsvTrack('time,latitude,longitude\nnot-a-date,49,2\n'), /no timestamped points/);
  assert.throws(() => parseCsvTrack('time,latitude,longitude\n"broken,49,2\n'), /unterminated quoted field/);
});

test('converts mph and ft/min, ignores speed columns with unknown units', () => {
  const csv = `time,latitude,longitude,ground speed mph,vertical speed ft/min\n2026-12-20T10:00:00Z,49,2,100,1000\n`;
  const point0 = parseCsvTrack(csv).points[0]!;
  assert.ok(Math.abs(point0.groundSpeedMps! - 44.704) < 1e-9, String(point0.groundSpeedMps));
  assert.ok(Math.abs(point0.verticalSpeedMps! - 5.08) < 1e-9, String(point0.verticalSpeedMps));

  const fpm = parseCsvTrack(`time,lat,lon,speed kt,vertical speed fpm\n2026-12-20T10:00:00Z,49,2,100,-500\n`).points[0]!;
  assert.ok(Math.abs(fpm.groundSpeedMps! - 51.4444) < 1e-9);
  assert.ok(Math.abs(fpm.verticalSpeedMps! + 2.54) < 1e-9);

  // Bare "vertical speed" keeps Planar's m/s; km/h still converts.
  const metric = parseCsvTrack(`time,lat,lon,speed (km/h),vertical speed\n2026-12-20T10:00:00Z,49,2,360,3\n`).points[0]!;
  assert.ok(Math.abs(metric.groundSpeedMps! - 100) < 1e-9);
  assert.equal(metric.verticalSpeedMps, 3);

  const unknown = parseCsvTrack(`time,lat,lon,ground speed furlongs,vertical speed in s\n2026-12-20T10:00:00Z,49,2,100,3\n`).points[0]!;
  assert.equal(unknown.groundSpeedMps, null);
  assert.equal(unknown.verticalSpeedMps, null);
  // fpm is not a ground speed.
  assert.equal(parseCsvTrack(`time,lat,lon,speed fpm\n2026-12-20T10:00:00Z,49,2,100\n`).points[0]!.groundSpeedMps, null);
});

test('reads offset-less ISO timestamps as UTC unless the header says local', () => {
  const expected = Date.UTC(2026, 11, 20, 10, 0, 5);
  const utcHeader = parseCsvTrack(`Time (UTC),Latitude,Longitude\n2026-12-20T10:00:05,49,2\n`);
  assert.equal(utcHeader.points[0]!.t, expected);
  // Default for track logs, with a space separator and fractional seconds too.
  const bare = parseCsvTrack(`time,lat,lon\n2026-12-20 10:00:05.250,49,2\n`);
  assert.equal(bare.points[0]!.t, expected + 250);
  // Explicit offsets are still honoured.
  assert.equal(parseCsvTrack(`time,lat,lon\n2026-12-20T11:00:05+01:00,49,2\n`).points[0]!.t, expected);
  const local = parseCsvTrack(`Time (local),lat,lon\n2026-12-20T10:00:05,49,2\n`);
  assert.equal(local.points[0]!.t, new Date(2026, 11, 20, 10, 0, 5).getTime());
});

test('rejects malformed ISO dates and malformed CSV quotes, while honoring UTF BOM after decoding', () => {
  assert.throws(() => parseCsvTrack('time,lat,lon\n2026-02-31T10:00:00Z,49,2\n'), /no timestamped points/);
  assert.throws(() => parseCsvTrack('time,lat,lon\n2026-01-01T10:00:00Z,49x,2\n"oops"tail\n'), /unexpected character/);
  const parsed = parseCsvTrack('\uFEFFtime,latitude,longitude\n2026-01-01T10:00:00Z,49,2\n');
  assert.equal(parsed.points.length, 1);
});

test('accepts a huge number of invalid rows without counting them as valid track points', () => {
  const csv = `time,lat,lon\n${'bad,999,999\n'.repeat(20_001)}2026-01-01T10:00:00Z,49,2\n`;
  assert.equal(parseCsvTrack(csv).points.length, 1);
});

test('caps dense invalid raw CSV rows before retaining the whole file as row arrays', () => {
  const csv = `time,lat,lon\n${'bad,0,0\n'.repeat(MAX_IMPORTED_RAW_RECORDS + 1)}`;
  assert.throws(() => parseCsvTrack(csv), CsvTrackError);
});

test('caps delimiter-heavy CSV rows before allocating a large cell array', () => {
  assert.throws(() => parseCsvTrack(`time,lat,lon${','.repeat(1_024)}`), /more than 1024 columns/);
});
