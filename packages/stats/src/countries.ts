import { distanceM, interpolateGreatCircle, type LatLon } from '@planar/shared';

/** Quantized Natural Earth country borders; each polygon has one outer ring and optional holes. */
export interface CountryShape {
  code: string;
  name: string;
  polygons: readonly (readonly (readonly number[])[])[];
}

const QUANTIZATION = 10;
const EARTH_STEP_M = 25_000;

interface PreparedRing {
  longitude: number[];
  latitude: number[];
  west: number;
  east: number;
  south: number;
  north: number;
  center: number;
}

interface PreparedPolygon {
  outer: PreparedRing | null;
  holes: PreparedRing[];
}

interface PreparedCountry {
  country: CountryShape;
  polygons: PreparedPolygon[];
}

// Country datasets are readonly inputs. Keeping compiled geometry by dataset identity lets route
// samples reuse unwrapped coordinates and bounds without retaining released datasets.
const preparedDatasets = new WeakMap<readonly CountryShape[], readonly PreparedCountry[]>();

function prepareRing(ring: readonly number[]): PreparedRing {
  const count = Math.floor(ring.length / 2);
  const longitude: number[] = [];
  const latitude: number[] = [];
  let west = Infinity;
  let east = -Infinity;
  let south = Infinity;
  let north = -Infinity;

  for (let index = 0; index < count; index++) {
    const raw = ring[index * 2]! / QUANTIZATION;
    const prior = longitude[index - 1];
    const lon = index === 0 || prior === undefined ? raw : raw + 360 * Math.round((prior - raw) / 360);
    const lat = ring[index * 2 + 1]! / QUANTIZATION;
    longitude.push(lon);
    latitude.push(lat);
    west = Math.min(west, lon);
    east = Math.max(east, lon);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }

  return { longitude, latitude, west, east, south, north, center: (west + east) / 2 };
}

function prepareCountries(countries: readonly CountryShape[]): readonly PreparedCountry[] {
  const cached = preparedDatasets.get(countries);
  if (cached) return cached;

  const prepared = countries.map((country) => ({
    country,
    polygons: country.polygons.map((polygon) => ({
      outer: polygon[0] ? prepareRing(polygon[0]) : null,
      holes: polygon.slice(1).map(prepareRing),
    })),
  }));
  preparedDatasets.set(countries, prepared);
  return prepared;
}

function insideRing(point: LatLon, ring: PreparedRing): boolean {
  const count = ring.longitude.length;
  if (count < 3 || point.lat < ring.south || point.lat > ring.north) return false;
  const x = point.lon + 360 * Math.round((ring.center - point.lon) / 360);
  if (x < ring.west || x > ring.east) return false;

  let inside = false;
  let previous = count - 1;
  for (let current = 0; current < count; current++) {
    const x1 = ring.longitude[current]!;
    const y1 = ring.latitude[current]!;
    const x2 = ring.longitude[previous]!;
    const y2 = ring.latitude[previous]!;
    if ((y1 > point.lat) !== (y2 > point.lat) && x < ((x2 - x1) * (point.lat - y1)) / (y2 - y1) + x1) inside = !inside;
    previous = current;
  }
  return inside;
}

function findCountry(point: LatLon, countries: readonly PreparedCountry[]): CountryShape | null {
  for (const preparedCountry of countries) {
    for (const polygon of preparedCountry.polygons) {
      if (polygon.outer && insideRing(point, polygon.outer) && !polygon.holes.some((hole) => insideRing(point, hole))) {
        return preparedCountry.country;
      }
    }
  }
  return null;
}

/** Return the first matching country or null for international waters and unmodelled islands. */
export function countryAt(point: LatLon, countries: readonly CountryShape[]): CountryShape | null {
  return findCountry(point, prepareCountries(countries));
}

/** Sample a route at 25 km, returning countries in order of first contact. */
export function countriesAlongPath(path: readonly LatLon[], countries: readonly CountryShape[]): string[] {
  if (!path.length) return [];
  const found = new Set<string>();
  const prepared = prepareCountries(countries);
  const add = (point: LatLon) => {
    const country = findCountry(point, prepared);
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
