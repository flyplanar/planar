/**
 * PMTiles v3 tile ids: tiles are numbered zoom by zoom, along a Hilbert curve inside each zoom.
 * Spec: https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md
 */

/** Number of tiles in all zoom levels strictly below `z` (= first tile id of zoom `z`). */
export function zoomBase(z: number): number {
  return (4 ** z - 1) / 3;
}

function rotate(n: number, xy: [number, number], rx: number, ry: number): void {
  if (ry === 0) {
    if (rx === 1) {
      xy[0] = n - 1 - xy[0];
      xy[1] = n - 1 - xy[1];
    }
    const t = xy[0];
    xy[0] = xy[1];
    xy[1] = t;
  }
}

export function zxyToTileId(z: number, x: number, y: number): number {
  if (!Number.isInteger(z) || z < 0 || z > 26) throw new RangeError(`zoom out of range: ${z}`);
  const n = 2 ** z;
  if (x < 0 || y < 0 || x >= n || y >= n) throw new RangeError(`tile ${z}/${x}/${y} out of range`);
  const xy: [number, number] = [x, y];
  let d = 0;
  for (let s = n / 2; s >= 1; s /= 2) {
    const rx = (xy[0] & s) > 0 ? 1 : 0;
    const ry = (xy[1] & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    rotate(s, xy, rx, ry);
  }
  return zoomBase(z) + d;
}

export function tileIdToZxy(id: number): [z: number, x: number, y: number] {
  if (!Number.isSafeInteger(id) || id < 0) throw new RangeError(`invalid tile id ${id}`);
  let z = 0;
  while (z <= 26 && zoomBase(z + 1) <= id) z++;
  if (z > 26) throw new RangeError(`tile id ${id} beyond zoom 26`);
  let t = id - zoomBase(z);
  const n = 2 ** z;
  const xy: [number, number] = [0, 0];
  for (let s = 1; s < n; s *= 2) {
    // Plain arithmetic, not bitwise ops: t exceeds 2^31 from zoom 16.
    const rx = Math.floor(t / 2) % 2;
    const ry = (t % 2) ^ rx;
    rotate(s, xy, rx, ry);
    xy[0] += s * rx;
    xy[1] += s * ry;
    t = Math.floor(t / 4);
  }
  return [z, xy[0], xy[1]];
}
