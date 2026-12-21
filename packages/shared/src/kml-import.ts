/**
 * KML track import (J5): timestamped Google Earth gx:Track placemarks. Coordinate-only KML
 * LineStrings are intentionally rejected because they do not contain enough information to
 * recover when the flight was recorded.
 */
import { normalizeImportedPoints, MAX_IMPORTED_TRACK_POINTS, type ImportedTrack } from './gpx-import.ts';
import { assertImportTextSize, isWellFormedXml, MAX_IMPORTED_RAW_RECORDS, parseUtcTimestamp } from './import-text.ts';
import type { TrackPoint } from './model.ts';

export class KmlError extends Error {
  override name = 'KmlError';
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) =>
      entity[0] === '#'
        ? String.fromCodePoint(entity[1] === 'x' || entity[1] === 'X' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1)))
        : (ENTITIES[entity] ?? match),
    )
    .trim();

const elementText = (xml: string, localName: string) =>
  new RegExp(`<(?:[\\w.-]+:)?${localName}\\b[^>]*>([\\s\\S]*?)</(?:[\\w.-]+:)?${localName}\\s*>`, 'i').exec(xml)?.[1];

function finiteNumber(value: string | undefined): number | null {
  if (value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseKml(xml: string): ImportedTrack {
  assertImportTextSize(xml);
  if (!/<kml\b/i.test(xml)) throw new KmlError('not a KML file');
  if (!isWellFormedXml(xml, 'kml')) throw new KmlError('malformed KML: XML elements are not balanced');

  const name = decode(elementText(xml, 'name') ?? '') || null;
  const raw: TrackPoint[] = [];
  let trackTags = 0;
  for (const _match of xml.matchAll(/<gx:Track\b/gi)) {
    trackTags++;
    if (trackTags > MAX_IMPORTED_RAW_RECORDS) throw new KmlError(`more than ${MAX_IMPORTED_RAW_RECORDS} KML track tags`);
  }
  let matchedTracks = 0;
  let rawPairs = 0;
  for (const match of xml.matchAll(/<gx:Track\b[^>]*>([\s\S]*?)<\/gx:Track\s*>/gi)) {
    matchedTracks++;
    if (matchedTracks > MAX_IMPORTED_RAW_RECORDS) throw new KmlError(`more than ${MAX_IMPORTED_RAW_RECORDS} KML track tags`);
    const body = match[1]!;
    const timeRe = /<(?:[\w.-]+:)?when\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?when\s*>/gi;
    const coordRe = /<gx:coord\b[^>]*>([\s\S]*?)<\/gx:coord\s*>/gi;
    let time = timeRe.exec(body);
    let coord = coordRe.exec(body);
    while (time || coord) {
      rawPairs++;
      if (rawPairs > MAX_IMPORTED_RAW_RECORDS) throw new KmlError(`more than ${MAX_IMPORTED_RAW_RECORDS} KML timestamp/coordinate pairs`);
      if (!time || !coord) throw new KmlError('malformed KML: gx:Track timestamps and coordinates differ');
      const timestamp = parseUtcTimestamp(decode(time[1]!));
      const values = decode(coord[1]!).split(/\s+/).map(Number);
      const lon = values[0];
      const lat = values[1];
      const alt = values.length > 2 ? values[2] : null;
      if (timestamp !== null && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat!) <= 90 && Math.abs(lon!) <= 180) {
        if (raw.length >= MAX_IMPORTED_TRACK_POINTS) throw new KmlError(`more than ${MAX_IMPORTED_TRACK_POINTS} points`);
        raw.push({
          t: timestamp,
          lat: lat!,
          lon: lon!,
          altGnssM: alt === null ? null : finiteNumber(String(alt)),
          groundSpeedMps: null,
          trackDeg: null,
          verticalSpeedMps: null,
          pressureHpa: null,
          horizontalAccuracyM: null,
          source: 'imported',
          phase: 'unknown',
        });
      }
      time = timeRe.exec(body);
      coord = coordRe.exec(body);
    }
  }
  if (matchedTracks !== trackTags) throw new KmlError('malformed KML: incomplete gx:Track element');

  if (!raw.length) throw new KmlError('no timestamped gx:Track points');
  return { name, points: normalizeImportedPoints(raw) };
}
