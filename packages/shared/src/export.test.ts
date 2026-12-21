import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CSV_COLUMNS, trackToCsv, trackToGpx, trackToKml } from './export.ts';
import { parseKml } from './kml-import.ts';
import type { TrackPoint } from './model.ts';

const p = (t: number, alt: number | null): TrackPoint => ({
  t,
  lat: 49.0097,
  lon: 2.5479,
  altGnssM: alt,
  groundSpeedMps: 240,
  trackDeg: null,
  verticalSpeedMps: null,
  pressureHpa: 812.3,
  horizontalAccuracyM: 5,
  source: 'gnss',
  phase: 'cruise',
});

test('trackToGpx: valid structure, escaped name, optional elevation', () => {
  const gpx = trackToGpx([p(Date.UTC(2026, 11, 20, 10), 11_000), p(Date.UTC(2026, 11, 20, 10, 0, 1), null)], { name: 'CDG → JFK <AF 6>' });
  assert.match(gpx, /^<\?xml version="1.0"/);
  assert.match(gpx, /<name>CDG → JFK &lt;AF 6&gt;<\/name>/);
  assert.equal((gpx.match(/<trkpt /g) ?? []).length, 2);
  assert.equal((gpx.match(/<ele>/g) ?? []).length, 1);
  assert.match(gpx, /<time>2026-12-20T10:00:00.000Z<\/time>/);
  assert.match(gpx, /<speed>240.00<\/speed>/);
});

test('trackToCsv: header, one row per point, empty cells for nulls', () => {
  const csv = trackToCsv([p(0, null)]);
  const [header, row] = csv.trim().split('\n');
  assert.equal(header, CSV_COLUMNS.join(','));
  assert.equal(row!.split(',').length, CSV_COLUMNS.length);
  assert.match(row!, /^1970-01-01T00:00:00.000Z,49.0097000,2.5479000,,240.00,,,812.30,5.0,gnss,cruise$/);
});

test('trackToKml: timestamped gx:Track round trips coordinates, altitude, and escaped names', () => {
  const points = [p(Date.UTC(2026, 11, 20, 10), 11_000), p(Date.UTC(2026, 11, 20, 10, 0, 1), null)];
  const kml = trackToKml(points, { name: 'CDG & JFK <AF 6>' });
  assert.match(kml, /xmlns:gx="http:\/\/www\.google\.com\/kml\/ext\/2\.2"/);
  assert.match(kml, /<name>CDG &amp; JFK &lt;AF 6&gt;<\/name>/);
  assert.equal((kml.match(/<gx:coord>/g) ?? []).length, 2);
  const parsed = parseKml(kml);
  assert.equal(parsed.name, 'CDG & JFK <AF 6>');
  assert.equal(parsed.points.length, 2);
  assert.equal(parsed.points[0]!.lon, points[0]!.lon);
  assert.equal(parsed.points[0]!.altGnssM, 11_000);
  assert.equal(parsed.points[1]!.altGnssM, null);
});

test('trackToKml: absolute altitude mode first in gx:Track only when altitudes exist', () => {
  const t = Date.UTC(2026, 11, 20, 10);
  const withAltitude = trackToKml([p(t, null), p(t + 1000, 11_000)], { name: 'AF 6' });
  // Viewers clamp a track without altitudeMode to the ground; it must precede <when>.
  assert.match(withAltitude, /<gx:Track>\s*<altitudeMode>absolute<\/altitudeMode>\s*<when>/);
  assert.equal(parseKml(withAltitude).points[1]!.altGnssM, 11_000);
  const flat = trackToKml([p(t, null), p(t + 1000, null)], { name: 'AF 6' });
  assert.doesNotMatch(flat, /altitudeMode/);
});
