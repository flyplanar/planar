import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_IMPORTED_RAW_RECORDS } from './import-text.ts';
import { KmlError, parseKml } from './kml-import.ts';

test('imports timestamped Google Earth tracks and derives speed and course', () => {
  const xml = `<?xml version="1.0"?>
<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2">
  <Document><name>Vol CDG &amp; JFK</name><Placemark><gx:Track>
    <altitudeMode>absolute</altitudeMode>
    <when>2026-12-20T10:00:00Z</when><gx:coord>2.0 49.0 1000</gx:coord>
    <when>2026-12-20T10:00:10Z</when><gx:coord>2.0 49.001 1100</gx:coord>
  </gx:Track></Placemark></Document>
</kml>`;

  const track = parseKml(xml);
  assert.equal(track.name, 'Vol CDG & JFK');
  assert.equal(track.points.length, 2);
  assert.equal(track.points[0]!.lon, 2);
  assert.equal(track.points[0]!.lat, 49);
  assert.equal(track.points[0]!.altGnssM, 1000);
  assert.equal(track.points[1]!.t, Date.parse('2026-12-20T10:00:10Z'));
  assert.ok(Math.abs(track.points[1]!.groundSpeedMps! - 11.1) < 0.3);
  assert.ok(Math.abs(track.points[1]!.trackDeg!) < 0.1);
});

test('merges track segments chronologically and keeps one fix per timestamp', () => {
  const xml = `<kml><Document><Placemark><gx:Track>
    <when>2026-01-01T10:00:01Z</when><gx:coord>2 49</gx:coord>
    <when>2026-01-01T10:00:00Z</when><gx:coord>2 48.999</gx:coord>
    <when>2026-01-01T10:00:01Z</when><gx:coord>2 49.1</gx:coord>
  </gx:Track></Placemark></Document></kml>`;

  const points = parseKml(xml).points;
  assert.equal(points.length, 2);
  assert.equal(points[0]!.t, Date.parse('2026-01-01T10:00:00Z'));
  assert.equal(points[1]!.lat, 49);
});

test('rejects coordinate-only KML because it has no flight times', () => {
  assert.throws(
    () => parseKml('<kml><Placemark><LineString><coordinates>2,49,100</coordinates></LineString></Placemark></kml>'),
    KmlError,
  );
  assert.throws(() => parseKml('<gpx/>'), KmlError);
});

test('rejects malformed or timezone-free tracks and honors explicit offsets', () => {
  assert.throws(() => parseKml('<kml><gx:Track>'), /XML elements are not balanced/);
  assert.throws(
    () => parseKml('<kml><gx:Track><when>2026-01-01T10:00:00Z</when><gx:coord>2 49</gx:coord></gx:Track></gx:Track></kml>'),
    /XML elements are not balanced/,
  );
  assert.throws(() => parseKml('<kml><gx:Track><when>2026-01-01T10:00:00Z</when></gx:Track></kml>'), /timestamps and coordinates differ/);
  assert.throws(
    () => parseKml('<kml><gx:Track><when>2026-01-01T10:00:00</when><gx:coord>2 49</gx:coord></gx:Track></kml>'),
    /no timestamped gx:Track points/,
  );
  const parsed = parseKml('<kml><gx:Track><when>2026-01-01T11:00:00+01:00</when><gx:coord>2 49</gx:coord></gx:Track></kml>');
  assert.equal(parsed.points[0]!.t, Date.parse('2026-01-01T10:00:00Z'));
});

test('caps dense malformed KML timestamp/coordinate pairs while scanning', () => {
  const pair = '<when>invalid</when><gx:coord>not-a-coordinate</gx:coord>';
  const xml = `<kml><gx:Track>${pair.repeat(MAX_IMPORTED_RAW_RECORDS + 1)}</gx:Track></kml>`;
  assert.throws(() => parseKml(xml), /malformed KML: XML elements are not balanced/);
});
