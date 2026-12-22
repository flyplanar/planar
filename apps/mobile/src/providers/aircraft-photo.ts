import { aircraftPhotoUrl, parseAircraftPhoto, type AircraftPhoto } from '@planar/shared';
import { APP_USER_AGENT, requestWithTimeout } from '@/network/request';

/** Planespotters allows its answers (not its images) to be kept for up to 24 hours. */
const CACHE_MS = 12 * 3_600_000;
const CACHE_MAX_ENTRIES = 32;
const TIMEOUT_MS = 15_000;
/** It also requires apps to say who they are and how to reach their publisher. */
const USER_AGENT = `${APP_USER_AGENT} (+mailto:planarair@metrixmedia.fr)`;

const cache = new Map<string, { expiresAt: number; photo: AircraftPhoto | null }>();

export function clearAircraftPhotoMemoryCache(): void {
  cache.clear();
}

/** Photo of the aircraft with this registration, or null when Planespotters has none. */
export async function loadAircraftPhoto(registration: string): Promise<AircraftPhoto | null> {
  const url = aircraftPhotoUrl(registration);
  const cached = cache.get(url);
  if (cached && cached.expiresAt > Date.now()) return cached.photo;
  const photo = await requestWithTimeout(url, {}, TIMEOUT_MS, async (response) => {
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Planespotters answered ${response.status}`);
    return parseAircraftPhoto(await response.json());
  }, USER_AGENT);
  cache.delete(url);
  cache.set(url, { photo, expiresAt: Date.now() + CACHE_MS });
  // Map iteration follows insertion order, so the oldest answer goes first.
  if (cache.size > CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  return photo;
}
