import { distanceM, type LatLon, unwrapLongitudes } from '@planar/shared';

/** GeoJSON Polygon coordinates: polygons → rings → [longitude, latitude] positions. */
export interface CountryPolygon {
  type: 'Polygon';
  coordinates: readonly (readonly (readonly [number, number])[])[];
}

/** GeoJSON MultiPolygon coordinates: multipolygons → polygons → rings → positions. */
export interface CountryMultiPolygon {
  type: 'MultiPolygon';
  coordinates: readonly (readonly (readonly (readonly [number, number])[])[])[];
}

export interface CountryArea {
  /** Stable identifier, preferably an ISO 3166-1 alpha-3 code. */
  id: string;
  name: string;
  geometry: CountryPolygon | CountryMultiPolygon;
}

export interface CountryOnTrack {
  id: string;
  name: string;
  /** Fraction of the track's great-circle length before the first intersection, from 0 to 1. */
  routeFraction: number;
}

interface Point {
  lon: number;
  lat: number;
}

interface Bounds {
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
}

interface PreparedPolygon {
  rings: readonly (readonly Point[])[];
  bounds: Bounds;
  centerLon: number;
}

interface PreparedCountry {
  country: CountryArea;
  polygons: readonly PreparedPolygon[];
}

const EPSILON = 1e-10;

function prepareRing(coordinates: readonly (readonly [number, number])[]): Point[] {
  const raw = coordinates
    .filter(([lon, lat]) => Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lat) <= 90)
    .map(([lon, lat]) => ({ lon, lat }));
  if (raw.length < 3) return [];

  // GeoJSON rings close by repeating the first position. Unwrap the open ring first, then close it
  // with the same world copy of the first point. This keeps small date-line polygons compact.
  const closed = raw.length > 3 && raw[0]!.lon === raw[raw.length - 1]!.lon && raw[0]!.lat === raw[raw.length - 1]!.lat;
  const open = closed ? raw.slice(0, -1) : raw;
  const unwrapped = unwrapLongitudes(open);
  const out = [...unwrapped];
  out.push({ ...unwrapped[0]! });
  return out;
}

function boundsOf(points: readonly Point[]): Bounds {
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const point of points) {
    minLon = Math.min(minLon, point.lon);
    maxLon = Math.max(maxLon, point.lon);
    minLat = Math.min(minLat, point.lat);
    maxLat = Math.max(maxLat, point.lat);
  }
  return { minLon, maxLon, minLat, maxLat };
}

function prepareCountry(country: CountryArea): PreparedCountry {
  const sourcePolygons = country.geometry.type === 'Polygon'
    ? [country.geometry.coordinates]
    : country.geometry.coordinates;
  const polygons: PreparedPolygon[] = [];
  for (const source of sourcePolygons) {
    if (source.length === 0) continue;
    const outer = prepareRing(source[0]!);
    if (outer.length < 4) continue;
    const outerBounds = boundsOf(outer);
    const centerLon = (outerBounds.minLon + outerBounds.maxLon) / 2;
    const rings: Point[][] = [outer];
    for (const holeSource of source.slice(1)) {
      const hole = prepareRing(holeSource);
      if (hole.length < 4) continue;
      const holeBounds = boundsOf(hole);
      const holeCenter = (holeBounds.minLon + holeBounds.maxLon) / 2;
      const shift = 360 * Math.round((centerLon - holeCenter) / 360);
      rings.push(hole.map((point) => ({ lon: point.lon + shift, lat: point.lat })));
    }
    polygons.push({ rings, bounds: outerBounds, centerLon });
  }
  return { country, polygons };
}

function cross(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx;
}

/** Return the segment parameter where p→q intersects a→b, including collinear overlaps. */
function intersectionParameters(p: Point, q: Point, a: Point, b: Point): number[] {
  const rx = q.lon - p.lon;
  const ry = q.lat - p.lat;
  const sx = b.lon - a.lon;
  const sy = b.lat - a.lat;
  const denominator = cross(rx, ry, sx, sy);
  const qpx = a.lon - p.lon;
  const qpy = a.lat - p.lat;

  if (Math.abs(denominator) <= EPSILON) {
    if (Math.abs(cross(qpx, qpy, rx, ry)) > EPSILON) return [];
    const length2 = rx * rx + ry * ry;
    if (length2 <= EPSILON) return [];
    const ta = (qpx * rx + qpy * ry) / length2;
    const tb = ((b.lon - p.lon) * rx + (b.lat - p.lat) * ry) / length2;
    return [ta, tb]
      .filter((t) => t >= -EPSILON && t <= 1 + EPSILON)
      .map((t) => Math.max(0, Math.min(1, t)));
  }

  const t = cross(qpx, qpy, sx, sy) / denominator;
  const u = cross(qpx, qpy, rx, ry) / denominator;
  if (t < -EPSILON || t > 1 + EPSILON || u < -EPSILON || u > 1 + EPSILON) return [];
  return [Math.max(0, Math.min(1, t))];
}

/** Point-in-ring test with the boundary treated as part of the country. */
function pointInRing(point: Point, ring: readonly Point[], longitudeShift = 0): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j]!;
    const b = ring[i]!;
    const aLon = a.lon + longitudeShift;
    const bLon = b.lon + longitudeShift;
    const dx = bLon - aLon;
    const dy = b.lat - a.lat;
    const px = point.lon - aLon;
    const py = point.lat - a.lat;
    if (
      Math.abs(cross(dx, dy, px, py)) <= EPSILON &&
      point.lon >= Math.min(aLon, bLon) - EPSILON && point.lon <= Math.max(aLon, bLon) + EPSILON &&
      point.lat >= Math.min(a.lat, b.lat) - EPSILON && point.lat <= Math.max(a.lat, b.lat) + EPSILON
    ) return true;

    const straddles = (a.lat > point.lat) !== (b.lat > point.lat);
    if (straddles && point.lon < ((bLon - aLon) * (point.lat - a.lat)) / (b.lat - a.lat) + aLon) inside = !inside;
  }
  return inside;
}

function pointInCountry(point: Point, country: PreparedCountry): boolean {
  for (const polygon of country.polygons) {
    const worldShift = 360 * Math.round((point.lon - polygon.centerLon) / 360);
    if (!pointInRing(point, polygon.rings[0]!, worldShift)) continue;
    let inHole = false;
    for (const hole of polygon.rings.slice(1)) {
      if (pointInRing(point, hole, worldShift)) {
        inHole = true;
        break;
      }
    }
    if (!inHole) return true;
  }
  return false;
}

function segmentBoundsOverlap(a: Point, b: Point, bounds: Bounds, shift: number): boolean {
  const minLon = Math.min(a.lon, b.lon);
  const maxLon = Math.max(a.lon, b.lon);
  const minLat = Math.min(a.lat, b.lat);
  const maxLat = Math.max(a.lat, b.lat);
  return maxLon + EPSILON >= bounds.minLon + shift && minLon - EPSILON <= bounds.maxLon + shift &&
    maxLat + EPSILON >= bounds.minLat && minLat - EPSILON <= bounds.maxLat;
}

function polygonBoundaryEvents(a: Point, b: Point, polygon: PreparedPolygon): number[] {
  const middleLon = (a.lon + b.lon) / 2;
  const shift = 360 * Math.round((middleLon - polygon.centerLon) / 360);
  if (!segmentBoundsOverlap(a, b, polygon.bounds, shift)) return [];
  const events: number[] = [];
  for (const ring of polygon.rings) {
    for (let i = 1; i < ring.length; i++) {
      const edgeA = ring[i - 1]!;
      const edgeB = ring[i]!;
      events.push(...intersectionParameters(a, b,
        { lon: edgeA.lon + shift, lat: edgeA.lat },
        { lon: edgeB.lon + shift, lat: edgeB.lat }));
    }
  }
  return events;
}

function countryEntryOnSegment(a: Point, b: Point, country: PreparedCountry): number | null {
  const events = [0, 1];
  const candidates: PreparedPolygon[] = [];
  for (const polygon of country.polygons) {
    const polygonEvents = polygonBoundaryEvents(a, b, polygon);
    if (polygonEvents.length > 0 || segmentBoundsOverlap(
      a,
      b,
      polygon.bounds,
      360 * Math.round((((a.lon + b.lon) / 2) - polygon.centerLon) / 360),
    )) {
      candidates.push(polygon);
      events.push(...polygonEvents);
    }
  }
  if (candidates.length === 0) return null;
  events.sort((left, right) => left - right);
  const uniqueEvents = events.filter((value, index) => index === 0 || value - events[index - 1]! > EPSILON);
  const at = (t: number): Point => ({ lon: a.lon + (b.lon - a.lon) * t, lat: a.lat + (b.lat - a.lat) * t });
  const inCandidate = (point: Point) => pointInCountry(point, { country: country.country, polygons: candidates });

  // An isolated touch still counts as an intersection, and the endpoints cover a track that
  // starts or ends inside a country.
  for (const event of uniqueEvents) if (inCandidate(at(event))) return event;
  for (let i = 1; i < uniqueEvents.length; i++) {
    const left = uniqueEvents[i - 1]!;
    const right = uniqueEvents[i]!;
    if (right - left > EPSILON && inCandidate(at((left + right) / 2))) return left;
  }
  return null;
}

/**
 * Countries whose polygon boundaries or interiors intersect a track, in first-encounter order.
 *
 * Track segments and polygon edges are intersected in unwrapped longitude/latitude coordinates,
 * so a segment from 179°E to 179°W is handled as a short date-line crossing. Segments are treated
 * as straight GeoJSON-style lines between input positions; callers should supply sufficiently
 * dense points for curved great-circle tracks. The track is only a centerline: this does not add
 * an aircraft-width corridor or infer countries from a flight plan.
 */
export function countriesAlongTrack(
  track: readonly LatLon[],
  countries: readonly CountryArea[],
): CountryOnTrack[] {
  if (track.length === 0 || countries.length === 0) return [];
  const valid = track.filter((point) => Number.isFinite(point.lon) && Number.isFinite(point.lat) && Math.abs(point.lat) <= 90);
  if (valid.length === 0) return [];
  const path = unwrapLongitudes(valid);
  const prepared = countries.map(prepareCountry);
  const segmentLengths: number[] = [];
  let totalLength = 0;
  for (let i = 1; i < path.length; i++) {
    const length = distanceM(path[i - 1]!, path[i]!);
    segmentLengths.push(length);
    totalLength += length;
  }

  const firstHitById = new Map<string, CountryOnTrack>();
  let distanceBeforeSegment = 0;
  for (let segmentIndex = 0; segmentIndex < path.length - 1; segmentIndex++) {
    const a = path[segmentIndex]!;
    const b = path[segmentIndex + 1]!;
    const segmentLength = segmentLengths[segmentIndex]!;
    for (const country of prepared) {
      const t = countryEntryOnSegment(a, b, country);
      if (t === null) continue;
      const routeFraction = totalLength > 0 ? (distanceBeforeSegment + segmentLength * t) / totalLength : 0;
      const candidate = {
        id: country.country.id,
        name: country.country.name,
        routeFraction,
      };
      const existing = firstHitById.get(country.country.id);
      if (!existing || candidate.routeFraction < existing.routeFraction) firstHitById.set(country.country.id, candidate);
    }
    distanceBeforeSegment += segmentLength;
  }

  // A one-position track has no segments but still intersects a country at its sole point.
  if (path.length === 1) {
    for (const country of prepared) {
      if (pointInCountry(path[0]!, country)) {
        firstHitById.set(country.country.id, { id: country.country.id, name: country.country.name, routeFraction: 0 });
      }
    }
  }
  return [...firstHitById.values()].sort((a, b) => a.routeFraction - b.routeFraction);
}
