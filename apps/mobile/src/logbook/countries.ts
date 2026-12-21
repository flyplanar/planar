import { countriesAlongTrack, type CountryArea, type CountryOnTrack } from '@planar/stats';
import { getCountryAreas } from '@/db/countries';
import { loadPointsDecimated } from '@/db/tracks';

const DEFAULT_MAX_POINTS_PER_TRACK = 1_024;
const MAX_POINTS_PER_TRACK = 4_096;
const MAX_CONCURRENT_TRACK_READS = 4;

/**
 * Calculates country crossings from recorded track points. Tracks are decimated before the
 * geometry calculation to keep the logbook responsive. Missing country data in an older
 * bundled `pois.db` is treated as an empty result until the app data is refreshed.
 */
export async function countriesForTracks(
  trackIds: readonly string[],
  maxPointsPerTrack = DEFAULT_MAX_POINTS_PER_TRACK,
): Promise<Map<string, CountryOnTrack[]>> {
  const ids = [...new Set(trackIds.map((id) => id.trim()).filter(Boolean))];
  const result = new Map<string, CountryOnTrack[]>(ids.map((id) => [id, []]));
  if (ids.length === 0) return result;

  const pointLimit = Number.isFinite(maxPointsPerTrack)
    ? Math.max(2, Math.min(MAX_POINTS_PER_TRACK, Math.floor(maxPointsPerTrack)))
    : DEFAULT_MAX_POINTS_PER_TRACK;

  let countries: CountryArea[];
  try {
    countries = await getCountryAreas();
  } catch (error) {
    if (isMissingCountryTable(error)) return result;
    throw error;
  }
  if (countries.length === 0) return result;

  let nextIndex = 0;
  const workerCount = Math.min(MAX_CONCURRENT_TRACK_READS, ids.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIndex < ids.length) {
        const index = nextIndex;
        nextIndex += 1;
        const id = ids[index]!;
        const points = await loadPointsDecimated(id, pointLimit);
        result.set(id, countriesAlongTrack(points, countries));
      }
    }),
  );

  return result;
}

function isMissingCountryTable(error: unknown): boolean {
  return error instanceof Error && /no such table:\s*['"`]?countries\b/i.test(error.message);
}
