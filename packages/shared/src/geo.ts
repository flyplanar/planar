/** Spherical-earth geodesy helpers. Accurate to ~0.5% — fine for display and stats. */

export const EARTH_RADIUS_M = 6_371_008.8; // IUGG mean radius
const DEG = Math.PI / 180;

export interface LatLon {
  lat: number;
  lon: number;
}

/** Great-circle distance in metres (haversine). */
export function distanceM(a: LatLon, b: LatLon): number {
  const dLat = (b.lat - a.lat) * DEG;
  const dLon = (b.lon - a.lon) * DEG;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial bearing from a to b, degrees in [0, 360). */
export function initialBearingDeg(a: LatLon, b: LatLon): number {
  const φ1 = a.lat * DEG;
  const φ2 = b.lat * DEG;
  const Δλ = (b.lon - a.lon) * DEG;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (Math.atan2(y, x) / DEG + 360) % 360;
}

/** Point at fraction f ∈ [0,1] along the great circle from a to b. */
export function interpolateGreatCircle(a: LatLon, b: LatLon, f: number): LatLon {
  const δ = distanceM(a, b) / EARTH_RADIUS_M;
  if (δ === 0) return { lat: a.lat, lon: a.lon };
  const φ1 = a.lat * DEG;
  const λ1 = a.lon * DEG;
  const φ2 = b.lat * DEG;
  const λ2 = b.lon * DEG;
  const A = Math.sin((1 - f) * δ) / Math.sin(δ);
  const B = Math.sin(f * δ) / Math.sin(δ);
  const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2);
  const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2);
  const z = A * Math.sin(φ1) + B * Math.sin(φ2);
  return {
    lat: Math.atan2(z, Math.sqrt(x * x + y * y)) / DEG,
    lon: Math.atan2(y, x) / DEG,
  };
}

/** Great-circle polyline with `segments` + 1 points (endpoints included). */
export function greatCirclePath(a: LatLon, b: LatLon, segments = 64): LatLon[] {
  const n = Math.max(1, Math.floor(segments));
  return Array.from({ length: n + 1 }, (_, i) => interpolateGreatCircle(a, b, i / n));
}
