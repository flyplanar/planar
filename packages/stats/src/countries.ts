import { distanceM, interpolateGreatCircle, type LatLon } from '@planar/shared';

/** Quantized Natural Earth country borders; each polygon has one outer ring and optional holes. */
export interface CountryShape {
  code: string;
  name: string;
  polygons: readonly (readonly (readonly number[])[])[];
}

const QUANTIZATION = 10;
const EARTH_STEP_M = 25_000;

function insideRing(point: LatLon, ring: readonly number[]): boolean {
  let inside = false;
  const count = Math.floor(ring.length / 2);
  if (count < 3) return false;
  const longitude: number[] = [];
  const latitude: number[] = [];
  for (let index = 0; index < count; index++) {
    const raw = ring[index * 2]! / QUANTIZATION;
    const prior = longitude[index - 1];
    longitude.push(index === 0 || prior === undefined ? raw : raw + 360 * Math.round((prior - raw) / 360));
    latitude.push(ring[index * 2 + 1]! / QUANTIZATION);
  }
  const west = Math.min(...longitude);
  const east = Math.max(...longitude);
  const x = point.lon + 360 * Math.round(((west + east) / 2 - point.lon) / 360);
  let previous = count - 1;
  for (let current = 0; current < count; current++) {
    const x1 = longitude[current]!;
    const y1 = latitude[current]!;
    const x2 = longitude[previous]!;
    const y2 = latitude[previous]!;
    if ((y1 > point.lat) !== (y2 > point.lat) && x < ((x2 - x1) * (point.lat - y1)) / (y2 - y1) + x1) inside = !inside;
    previous = current;
  }
  return inside;
}

/** Return the first matching country or null for international waters and unmodelled islands. */
export function countryAt(point: LatLon, countries: readonly CountryShape[]): CountryShape | null {
  for (const country of countries) {
    for (const polygon of country.polygons) {
      const [outer, ...holes] = polygon;
      if (outer && insideRing(point, outer) && !holes.some((hole) => insideRing(point, hole))) return country;
    }
  }
  return null;
}

/** Sample a route at 25 km, returning countries in order of first contact. */
export function countriesAlongPath(path: readonly LatLon[], countries: readonly CountryShape[]): string[] {
  if (!path.length) return [];
  const found = new Set<string>();
  const add = (point: LatLon) => {
    const country = countryAt(point, countries);
    if (country) found.add(country.code);
  };
  add(path[0]!);
  for (let segment = 1; segment < path.length; segment++) {
    const from = path[segment - 1]!;
    const to = path[segment]!;
    const steps = Math.max(1, Math.ceil(distanceM(from, to) / EARTH_STEP_M));
    for (let index = 1; index <= steps; index++) add(interpolateGreatCircle(from, to, index / steps));
  }
  return [...found];
}
