import type { LatLon } from '@planar/shared';
import { countriesAlongTrack, type CountryArea } from './countries.ts';

/** An IANA timezone identifier and its polygon or multipolygon geometry. */
export interface TimezoneArea {
  tzid: string;
  geometry: CountryArea['geometry'];
}

/** The first point along a route that enters or touches an IANA timezone area. */
export interface TimezoneOnTrack {
  tzid: string;
  routeFraction: number;
}

/**
 * IANA timezone identifiers whose boundaries or interiors intersect a track, ordered by first
 * encounter. The full boundary dataset can intentionally contain overlaps in disputed areas, so
 * a route may receive more than one identifier at the same route fraction.
 */
export function timezonesAlongTrack(
  track: readonly LatLon[],
  timezones: readonly TimezoneArea[],
): TimezoneOnTrack[] {
  const areas: CountryArea[] = timezones.map(({ tzid, geometry }) => ({ id: tzid, name: tzid, geometry }));
  return countriesAlongTrack(track, areas).map(({ id, routeFraction }) => ({ tzid: id, routeFraction }));
}

/** IANA timezone identifiers containing a single geographic point, including overlaps. */
export function timezonesAtPoint(point: LatLon, timezones: readonly TimezoneArea[]): string[] {
  return timezonesAlongTrack([point], timezones).map(({ tzid }) => tzid);
}
