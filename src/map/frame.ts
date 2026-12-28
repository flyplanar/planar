/**
 * Camera that shows an area inside one part of a map view, computed without camera padding.
 *
 * MapLibre keeps a camera's padding for as long as the camera lives and still limits the centre as
 * if the whole view were visible: with a tall bottom padding the map can no longer be moved to the
 * north. Placing the area with the centre alone leaves the whole world within reach.
 */

/** Size in points of the world at zoom 0 (MapLibre's 512-point tiles). */
const WORLD_PT = 512;
/** Latitude where the Web Mercator square ends. */
const MAX_LAT = 85.051129;

/** The world is never shown shorter than the view: MapLibre refuses a smaller zoom. */
const minZoom = (size: { height: number }) => Math.log2(size.height / WORLD_PT);

/** Zoom at which `bounds` just fill `area`. */
function fitZoom([west, south, east, north]: Bounds, area: VisibleArea): number {
  const spanX = Math.max((east - west) / 360, 1e-9);
  const spanY = Math.max(mercatorY(south) - mercatorY(north), 1e-9);
  const width = Math.max(1, area.right - area.left);
  const height = Math.max(1, area.bottom - area.top);
  return Math.log2(Math.min(width / spanX, height / spanY) / WORLD_PT);
}

export type Bounds = readonly [west: number, south: number, east: number, north: number];
/** Part of the view to use, in points from the view's top left corner. */
export type VisibleArea = { top: number; right: number; bottom: number; left: number };
export type MapFrame = { center: [number, number]; zoom: number };

const mercatorY = (lat: number) => {
  const sin = Math.sin((Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)) * Math.PI) / 180);
  return 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI);
};
const latitudeOf = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

/** Bounds of the first areas of a list that can be shown together: the later ones would not fit any more. */
export function boundsTogether(list: readonly Bounds[], size: { height: number }, area: VisibleArea): Bounds | null {
  let all: Bounds | null = null;
  for (const b of list) {
    const next: Bounds = all ? [Math.min(all[0], b[0]), Math.min(all[1], b[1]), Math.max(all[2], b[2]), Math.max(all[3], b[3])] : b;
    if (all && fitZoom(next, area) < minZoom(size)) break;
    all = next;
  }
  return all;
}

/** Centre and zoom that fit `bounds` in `area` of a `width` × `height` view, never closer than `maxZoom`. */
export function frameBounds(bounds: Bounds, size: { width: number; height: number }, area: VisibleArea, maxZoom: number): MapFrame {
  const [west, south, east, north] = bounds;
  const top = mercatorY(north);
  const bottom = mercatorY(south);
  const zoom = Math.max(minZoom(size), Math.min(maxZoom, fitZoom(bounds, area)));
  const world = WORLD_PT * 2 ** zoom;

  const x = (west + east) / 720 + 0.5 + (size.width / 2 - (area.left + area.right) / 2) / world;
  const y = (top + bottom) / 2 + (size.height / 2 - (area.top + area.bottom) / 2) / world;
  const edge = size.height / 2 / world;
  const lon = ((((x - 0.5) * 360 + 180) % 360) + 360) % 360 - 180;
  return { center: [lon, latitudeOf(Math.max(edge, Math.min(1 - edge, y)))], zoom };
}
