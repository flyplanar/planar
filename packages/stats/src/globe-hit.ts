/**
 * Orthographic projection of the logbook globe, and screen-space hit-testing of its routes.
 * The projection functions are worklets: the mobile globe draws with them on the UI thread and the
 * hit test runs them on the JS thread, so both always agree on where a route is on screen.
 */

/** Sphere radius as a share of the canvas's shorter side. */
export const GLOBE_RADIUS_RATIO = 0.405;
export const DEFAULT_GLOBE_HIT_RADIUS_PX = 18;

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

export interface GlobeHitRoute {
  id: string;
  points: readonly GlobeUnitVector[];
}

export interface GlobeHitViewport {
  width: number;
  height: number;
  centerLonRad: number;
  centerLatRad: number;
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

function pointToSegmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 1e-9) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lenSq));
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

/**
 * Returns the id of the closest visible route segment within maxDistancePx of (tapX, tapY),
 * clipped at the horizon exactly as the globe draws it. Returns null when no route is within range.
 * On a tie (routes drawn on top of each other) the earliest route in the list wins.
 */
export function findNearestGlobeRoute(
  tapX: number,
  tapY: number,
  viewport: GlobeHitViewport,
  routes: readonly GlobeHitRoute[],
  maxDistancePx = DEFAULT_GLOBE_HIT_RADIUS_PX,
): string | null {
  const { width, height, centerLonRad, centerLatRad } = viewport;
  const radius = globeRadius(width, height);
  if (!(radius > 0) || !(maxDistancePx >= 0)) return null;
  const transform = createGlobeProjection(centerLonRad, centerLatRad, width / 2, height / 2, radius);

  let bestId: string | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const route of routes) {
    if (route.points.length < 2) continue;
    let prev = projectGlobeVector(route.points[0]!, transform);
    for (let i = 1; i < route.points.length; i++) {
      const curr = projectGlobeVector(route.points[i]!, transform);
      let start: { x: number; y: number } | null = null;
      let end: { x: number; y: number } | null = null;
      if (prev.depth >= 0 && curr.depth >= 0) {
        start = prev;
        end = curr;
      } else if (prev.depth >= 0) {
        start = prev;
        end = globeHorizonPoint(prev, curr, transform);
      } else if (curr.depth >= 0) {
        start = globeHorizonPoint(prev, curr, transform);
        end = curr;
      }
      if (start && end) {
        const d = pointToSegmentDistance(tapX, tapY, start.x, start.y, end.x, end.y);
        if (d < bestDistance) {
          bestDistance = d;
          bestId = route.id;
        }
      }
      prev = curr;
    }
  }
  return bestDistance <= maxDistancePx ? bestId : null;
}
