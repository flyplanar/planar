/**
 * Orthographic projection of the logbook globe. The functions are worklets: the mobile globe draws
 * with them on the UI thread.
 */

/** Sphere radius as a share of the canvas's shorter side. */
export const GLOBE_RADIUS_RATIO = 0.405;

export interface GlobeUnitVector {
  x: number;
  y: number;
  z: number;
}

/** A projected point; `depth` is negative on the hidden hemisphere. */
export interface GlobeProjection {
  x: number;
  y: number;
  depth: number;
}

/** Precomputed rotation and placement of the sphere for one frame. */
export interface GlobeProjectionTransform {
  cx: number;
  cy: number;
  radius: number;
  sinCenterLon: number;
  cosCenterLon: number;
  sinCenterLat: number;
  cosCenterLat: number;
}

/** Converts geographic degrees into a 3D unit vector on the unit sphere. */
export function globeUnitVector(latDeg: number, lonDeg: number): GlobeUnitVector {
  'worklet';
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const cosLat = Math.cos(lat);
  return { x: cosLat * Math.cos(lon), y: cosLat * Math.sin(lon), z: Math.sin(lat) };
}

/** Radius of the sphere drawn in a canvas of this size. */
export function globeRadius(width: number, height: number): number {
  'worklet';
  return Math.max(0, Math.min(width, height) * GLOBE_RADIUS_RATIO);
}

/** Transform that turns (centerLon, centerLat), in radians, to face the viewer at (cx, cy). */
export function createGlobeProjection(
  centerLon: number,
  centerLat: number,
  cx: number,
  cy: number,
  radius: number,
): GlobeProjectionTransform {
  'worklet';
  return {
    cx,
    cy,
    radius,
    sinCenterLon: Math.sin(centerLon),
    cosCenterLon: Math.cos(centerLon),
    sinCenterLat: Math.sin(centerLat),
    cosCenterLat: Math.cos(centerLat),
  };
}

/** Orthographic projection of a point of the unit sphere. */
export function projectGlobeVector(vector: GlobeUnitVector, transform: GlobeProjectionTransform): GlobeProjection {
  'worklet';
  const centerPlane = vector.x * transform.cosCenterLon + vector.y * transform.sinCenterLon;
  return {
    x: transform.cx + transform.radius * (vector.y * transform.cosCenterLon - vector.x * transform.sinCenterLon),
    y: transform.cy - transform.radius * (transform.cosCenterLat * vector.z - transform.sinCenterLat * centerPlane),
    depth: transform.sinCenterLat * vector.z + transform.cosCenterLat * centerPlane,
  };
}

/** Point where a projected segment crosses the sphere's circular horizon. */
export function globeHorizonPoint(
  a: GlobeProjection,
  b: GlobeProjection,
  transform: GlobeProjectionTransform,
): { x: number; y: number } {
  'worklet';
  const denominator = a.depth - b.depth;
  const t = denominator === 0 ? 0.5 : a.depth / denominator;
  const dx = a.x + (b.x - a.x) * t - transform.cx;
  const dy = a.y + (b.y - a.y) * t - transform.cy;
  const length = Math.sqrt(dx * dx + dy * dy) || 1;
  return { x: transform.cx + (dx * transform.radius) / length, y: transform.cy + (dy * transform.radius) / length };
}
