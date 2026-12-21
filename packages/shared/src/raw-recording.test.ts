import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseRawRecording,
  rawHeaderLine,
  rawLocationLine,
  rawMarkerLine,
  rawPressureLine,
  RawRecordingError,
  RAW_RECORDING_FORMAT,
} from './raw-recording.ts';

const T0 = Date.UTC(2026, 11, 20, 10);

const header = rawHeaderLine({
  trackId: 'track-1',
  createdAt: T0,
  appVersion: '0.1.0',
  platform: 'ios',
  osVersion: '26.2',
  device: 'iPhone 17',
});

// Shaped like an expo-location LocationObject on iOS, extra fields included.
const fix = (i: number) => ({
  timestamp: T0 + i * 1000,
  coords: {
    latitude: 49 + i * 0.001,
    longitude: 2.5,
    altitude: 120.5 + i,
    accuracy: 4.7,
    altitudeAccuracy: 3.2,
    speed: -1,
    heading: -1,
    ellipsoidalAltitude: 166.1,
  },
  mocked: false,
});

test('round trip keeps every field the OS gave', () => {
  const text = header + rawLocationLine(fix(0), T0 + 50) + rawPressureLine(1013.25, T0 + 200) + rawLocationLine(fix(1), T0 + 1050);
  const r = parseRawRecording(text);
  assert.equal(r.header.format, RAW_RECORDING_FORMAT);
  assert.equal(r.header.trackId, 'track-1');
  assert.equal(r.header.device, 'iPhone 17');
  assert.equal(r.locations.length, 2);
  assert.equal(r.locations[0]!.receivedAt, T0 + 50);
  assert.deepEqual(r.locations[1]!.location, fix(1));
  assert.deepEqual(r.pressures, [{ t: T0 + 200, hPa: 1013.25 }]);
  assert.equal(r.truncated, false);
  assert.equal(r.capped, false);
  assert.equal(r.skipped, 0);
});

test('missing coordinates become null, absent altitudeAccuracy stays absent', () => {
  const loc = { timestamp: T0, coords: { latitude: 1, longitude: 2 } };
  const r = parseRawRecording(header + rawLocationLine(loc, T0));
  const c = r.locations[0]!.location.coords;
  assert.equal(c.altitude, null);
  assert.equal(c.accuracy, null);
  assert.equal(c.speed, null);
  assert.equal(c.heading, null);
  assert.equal('altitudeAccuracy' in c, false);
});

test('a cut-short last line is dropped and flagged', () => {
  const full = header + rawLocationLine(fix(0), T0) + rawLocationLine(fix(1), T0 + 1000);
  const r = parseRawRecording(full.slice(0, -20));
  assert.equal(r.truncated, true);
  assert.equal(r.locations.length, 1);
});

test('a corrupt line before the end is dropped and counted, the rest is kept', () => {
  // What a failed append leaves: a cut line, then the writer's fresh line.
  const text = header + rawLocationLine(fix(0), T0) + '{"k":"loc","rx":1,"lo\n' + rawLocationLine(fix(1), T0 + 1000);
  const r = parseRawRecording(text);
  assert.equal(r.corrupt, 1);
  assert.equal(r.skipped, 0);
  assert.equal(r.truncated, false);
  assert.deepEqual(
    r.locations.map((l) => l.location.timestamp),
    [fix(0).timestamp, fix(1).timestamp],
  );
});

test('a corrupt first line is still not a recording', () => {
  const text = '{"k":"header",\n' + rawLocationLine(fix(0), T0);
  assert.throws(() => parseRawRecording(text), (e: unknown) => e instanceof RawRecordingError && e.line === 1);
});

test('blank lines and a missing final newline are fine', () => {
  const text = header + '\n' + rawLocationLine(fix(0), T0).trimEnd();
  const r = parseRawRecording(text);
  assert.equal(r.locations.length, 1);
  assert.equal(r.truncated, false);
});

test('unknown kinds and invalid records are skipped, markers are read', () => {
  const text =
    header +
    rawMarkerLine('resume', T0 + 5000) +
    '{"k":"future","x":1}\n' +
    rawLocationLine({ timestamp: T0, coords: { latitude: 95, longitude: 0 } }, T0) +
    rawPressureLine(-3, T0) +
    '[1,2]\n' +
    rawLocationLine(fix(2), T0 + 2000) +
    rawMarkerLine('cap', T0 + 6000);
  const r = parseRawRecording(text);
  assert.deepEqual(r.resumes, [T0 + 5000]);
  assert.equal(r.capped, true);
  assert.equal(r.skipped, 4);
  assert.equal(r.locations.length, 1);
  assert.equal(r.pressures.length, 0);
});

test('rejects files that are not recordings', () => {
  assert.throws(() => parseRawRecording(''), RawRecordingError);
  assert.throws(() => parseRawRecording('\n\n'), RawRecordingError);
  assert.throws(() => parseRawRecording(rawLocationLine(fix(0), T0)), RawRecordingError);
  assert.throws(() => parseRawRecording('<gpx></gpx>'), RawRecordingError);
  assert.throws(() => parseRawRecording('{"k":"header","format":99,"trackId":"x","createdAt":1}\n'), /Unsupported format/);
  assert.throws(() => parseRawRecording('{"k":"header","format":1}\n'), /Incomplete header/);
});
