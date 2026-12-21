import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trackToGpx } from './export.ts';
import { GpxError, parseGpx } from './gpx-import.ts';
import { MAX_IMPORTED_RAW_RECORDS } from './import-text.ts';
import type { TrackPoint } from './model.ts';

const pt = (i: number): TrackPoint => ({
  t: Date.UTC(2026, 11, 20, 10) + i * 1000,
  lat: 49 + i * 0.002,
  lon: 2.5,
  altGnssM: 1000 + i,
  groundSpeedMps: 222,
  trackDeg: 0,
  verticalSpeedMps: null,
  pressureHpa: null,
  horizontalAccuracyM: 5,
  source: 'gnss',
  phase: 'cruise',
});

test('round trip with our own export', () => {
  const gpx = trackToGpx([pt(0), pt(1), pt(2)], { name: 'CDG → NCE & co' });
  const { name, points } = parseGpx(gpx);
  assert.equal(name, 'CDG → NCE & co');
  assert.equal(points.length, 3);
  assert.equal(points[1]!.t, pt(1).t);
  assert.equal(points[2]!.altGnssM, 1002);
  assert.equal(points[0]!.groundSpeedMps, 222);
  assert.equal(points[0]!.source, 'imported');
});

test('other writers: single quotes, lon before lat, namespaces, no speed, unsorted, duplicates', () => {
  const xml = `<?xml version='1.0'?>
<gpx xmlns='http://www.topografix.com/GPX/1/1' version='1.1'>
 <trk><name><![CDATA[Vol AF 6]]></name><trkseg>
  <trkpt lon='2.0' lat='49.0'><ele>100</ele><time>2026-12-20T10:00:10Z</time></trkpt>
  <trkpt lon='2.0' lat='48.9'><time>2026-12-20T10:00:00Z</time></trkpt>
  <trkpt lon='2.0' lat='48.9'><time>2026-12-20T10:00:00Z</time></trkpt>
  <trkpt lon='2.0' lat='bad'><time>2026-12-20T10:00:05Z</time></trkpt>
  <trkpt lon='2.0' lat='49.1'/>
 </trkseg></trk></gpx>`;
  const { name, points } = parseGpx(xml);
  assert.equal(name, 'Vol AF 6');
  assert.equal(points.length, 2);
  assert.equal(points[0]!.lat, 48.9);
  // 0.1° of latitude ≈ 11.1 km in 10 s.
  assert.ok(Math.abs(points[1]!.groundSpeedMps! - 1112) < 5, String(points[1]!.groundSpeedMps));
  assert.ok(Math.abs(points[1]!.trackDeg!) < 1e-6);
});

test('route points are used when there is no track; garbage is rejected', () => {
  const xml = `<gpx><rte><rtept lat="1" lon="2"><time>2026-01-01T00:00:00Z</time></rtept></rte></gpx>`;
  assert.equal(parseGpx(xml).points.length, 1);
  assert.throws(() => parseGpx('<kml/>'), GpxError);
  assert.throws(() => parseGpx('<gpx><trk><trkpt lat="1" lon="2"/></trk></gpx>'), GpxError);
});

test('requires a complete GPX document and timezone-qualified timestamps', () => {
  assert.throws(() => parseGpx('<gpx><trk><trkpt lat="49" lon="2">'), /XML elements are not balanced/);
  assert.throws(() => parseGpx('<gpx><trk><trkpt lat="49" lon="2"><time>2026-01-01T10:00:00</time></trkpt></trk></gpx>'), /no timestamped points/);
  const parsed = parseGpx('<gpx><trk><trkpt lat="49" lon="2"><time>2026-01-01T11:00:00+01:00</time></trkpt></trk></gpx>');
  assert.equal(parsed.points[0]!.t, Date.parse('2026-01-01T10:00:00Z'));
});

test('rejects a truncated GPX point instead of importing a partial track', () => {
  assert.throws(() => parseGpx('<gpx><trk><trkpt lat="49" lon="2"></trk></gpx>'), /XML elements are not balanced/);
  assert.throws(
    () => parseGpx('<gpx><trk><trkpt lat="49" lon="2"><time>2026-01-01T10:00:00Z</time></trkpt></gpx>'),
    /XML elements are not balanced/,
  );
});

test('rejects malformed attribute syntax and undefined XML entities', () => {
  assert.throws(
    () => parseGpx('<gpx><trk><trkpt lat="49" lon="2" malformedAttr><time>2026-01-01T10:00:00Z</time></trkpt></trk></gpx>'),
    /XML elements are not balanced/,
  );
  assert.throws(
    () => parseGpx('<gpx><trk><name>&bogus;</name><trkpt lat="49" lon="2"><time>2026-01-01T10:00:00Z</time></trkpt></trk></gpx>'),
    /XML elements are not balanced/,
  );
});

test('rejects forbidden CDATA terminators and XML declarations outside the prolog', () => {
  const point = '<trk><trkpt lat="49" lon="2"><time>2026-01-01T10:00:00Z</time></trkpt></trk>';
  assert.throws(() => parseGpx(`<gpx>]]>${point}</gpx>`), /XML elements are not balanced/);
  assert.throws(() => parseGpx(`<gpx>${point}</gpx><?xml version="1.0"?>`), /XML elements are not balanced/);
});

test('caps dense malformed GPX point tags before allocating match arrays', () => {
  const xml = `<gpx><trk>${'<trkpt lat="bad" lon="2"/>'.repeat(MAX_IMPORTED_RAW_RECORDS + 1)}</trk></gpx>`;
  assert.throws(() => parseGpx(xml), /malformed GPX: XML elements are not balanced/);
});
