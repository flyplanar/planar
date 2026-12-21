import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CSV_COLUMNS, trackToCsv } from './export.ts';
import { CsvTrackError, parseCsvTrack } from './csv-import.ts';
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
