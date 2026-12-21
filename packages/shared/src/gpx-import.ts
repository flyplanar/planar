/**
 * GPX import (J5): tracks recorded by other apps or devices, read into TrackPoints. A small
 * tolerant scanner rather than an XML parser (Hermes has no DOMParser): it reads <trkpt> (or
 * <rtept> when there is no track) with lat/lon attributes, <ele>, <time>, and speed/course from
 * GPX 1.0 elements or the Garmin TrackPointExtension.
 */
import { distanceM, initialBearingDeg } from './geo.ts';
import { assertImportTextSize, isWellFormedXml, MAX_IMPORTED_RAW_RECORDS, parseUtcTimestamp } from './import-text.ts';
import type { TrackPoint } from './model.ts';

export class GpxError extends Error {
  override name = 'GpxError';
}

export interface ImportedTrack {
  name: string | null;
  points: TrackPoint[];
}

/** Larger files are refused: a 1 Hz 20 h flight is 72 000 points. */
export const MAX_IMPORTED_TRACK_POINTS = 200_000;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
      e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITIES[e] ?? m),
    )
    .trim();

const attr = (tag: string, name: string) => new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`).exec(tag)?.[1];
/** Text of the first child element with this local name (any namespace prefix). */
const child = (body: string, name: string) => new RegExp(`<(?:[\\w-]+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`).exec(body)?.[1];
const num = (s: string | undefined) => {
  if (s === undefined) return null;
  const v = Number(decode(s));
  return Number.isFinite(v) ? v : null;
};

export function parseGpx(xml: string): ImportedTrack {
  assertImportTextSize(xml);
  if (!/<gpx\b/i.test(xml)) throw new GpxError('not a GPX file');
  if (!isWellFormedXml(xml, 'gpx')) throw new GpxError('malformed GPX: XML elements are not balanced');
  const trk = /<trk\b[\s\S]*?<\/trk>/.exec(xml)?.[0];
  const name = decode(child(trk ?? xml, 'name') ?? '') || null;
  const kind = /<trkpt\b/.test(xml) ? 'trkpt' : 'rtept';
  const re = new RegExp(`<${kind}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${kind}>)`, 'g');

  const raw: TrackPoint[] = [];
  let pointTags = 0;
  for (const _match of xml.matchAll(new RegExp(`<${kind}\\b`, 'gi'))) {
    pointTags++;
    if (pointTags > MAX_IMPORTED_RAW_RECORDS) throw new GpxError(`more than ${MAX_IMPORTED_RAW_RECORDS} GPX point tags`);
  }
  let matchedTags = 0;
  for (const m of xml.matchAll(re)) {
    matchedTags++;
    if (matchedTags > MAX_IMPORTED_RAW_RECORDS) throw new GpxError(`more than ${MAX_IMPORTED_RAW_RECORDS} GPX point tags`);
    const lat = num(attr(m[1]!, 'lat'));
    const lon = num(attr(m[1]!, 'lon'));
    const body = m[2] ?? '';
    const time = child(body, 'time');
    const t = time ? parseUtcTimestamp(decode(time)) : null;
    if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180 || t === null) continue;
    if (raw.length >= MAX_IMPORTED_TRACK_POINTS) throw new GpxError(`more than ${MAX_IMPORTED_TRACK_POINTS} points`);
    const speed = num(child(body, 'speed'));
    const course = num(child(body, 'course'));
    raw.push({
      t,
      lat,
      lon,
      altGnssM: num(child(body, 'ele')),
      groundSpeedMps: speed !== null && speed >= 0 ? speed : null,
      trackDeg: course !== null && course >= 0 && course < 360 ? course : null,
      verticalSpeedMps: null,
      pressureHpa: null,
      horizontalAccuracyM: null,
      source: 'imported',
      phase: 'unknown',
    });
  }
  if (matchedTags !== pointTags) throw new GpxError(`malformed GPX: incomplete ${kind} element`);
  if (!raw.length) throw new GpxError('no timestamped points');

  return { name, points: normalizeImportedPoints(raw) };
}

/** Chronological order, one point per timestamp, with speed and course filled from positions. */
export function normalizeImportedPoints(raw: readonly TrackPoint[]): TrackPoint[] {
  const ordered = [...raw].sort((a, b) => a.t - b.t);
  const points = ordered.filter((p, i) => i === 0 || p.t !== ordered[i - 1]!.t);

  // Fill speed and track from the positions where the file has none.
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]!;
    const p = points[i]!;
    const dt = (p.t - prev.t) / 1000;
    if (dt <= 0 || dt > 120) continue;
    const d = distanceM(prev, p);
    if (p.groundSpeedMps === null) points[i] = { ...p, groundSpeedMps: d / dt };
    if (p.trackDeg === null && d / dt >= 1) points[i] = { ...points[i]!, trackDeg: initialBearingDeg(prev, p) };
  }
  if (points.length > 1 && points[0]!.groundSpeedMps === null) points[0] = { ...points[0]!, groundSpeedMps: points[1]!.groundSpeedMps };
  return points;
}
