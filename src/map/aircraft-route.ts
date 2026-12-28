import { greatCirclePath, unwrapLongitudes, type LatLon } from '@planar/shared';

/** The way flown to the aircraft and the one left, drawn on the same side of the antimeridian, with the aircraft between them. */
export function splitRoute(from: LatLon, to: LatLon, at: LatLon): { flown: LatLon[]; left: LatLon[]; at: LatLon } {
  const first = greatCirclePath(from, at, 64);
  const whole = unwrapLongitudes([...first, ...greatCirclePath(at, to, 64).slice(1)]);
  const cut = first.length - 1;
  return { flown: whole.slice(0, cut + 1), left: whole.slice(cut), at: whole[cut]! };
}
