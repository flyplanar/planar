import { distanceM, type LatLon } from './geo.ts';

/** Live position of the aircraft operating a flight, from the public adsb.lol API. */
export interface IncomingAircraft {
  registration: string | null;
  callsign: string | null;
  type: string | null;
  latitude: number;
  longitude: number;
  altitudeFt: number | null;
  groundSpeedKt: number | null;
  trackDeg: number | null;
  /** It says itself that it is on the ground. */
  onGround?: boolean;
  /** Feet per minute, negative in descent. */
  verticalRateFpm?: number | null;
  positionAgeSeconds: number | null;
  fetchedAt: number;
}

export interface TrackedAircraftQuery {
  /** Prefer an exact aircraft identity when a status provider has supplied it. */
  registration?: string | null;
  /** Exact ICAO callsign such as `BAW123`; never an IATA flight number such as `BA123`. */
  callsign?: string | null;
}

export interface GpsAdsbCorrelation {
  separationM: number;
  gpsAgeSeconds: number;
  adsbAgeSeconds: number;
  fresh: boolean;
}

/** Both positions must be at most this old to be described as a current comparison. */
export const ADSB_CORRELATION_MAX_AGE_SECONDS = 90;

type GetResponse = { status: number; json(): Promise<unknown> };
type AdsbGet = (url: string, init: { headers: Record<string, string> }) => Promise<GetResponse>;
type AdsbCandidate = Record<string, unknown>;

function normalizedCallsign(callsign: string): string {
  return callsign.trim().toUpperCase();
}

function isCallsign(value: string): boolean {
  return /^[A-Z0-9]{2,8}$/.test(value);
}

function candidatesFrom(body: unknown): AdsbCandidate[] {
  const aircraft = body && typeof body === 'object' && Array.isArray((body as { ac?: unknown }).ac) ? (body as { ac: unknown[] }).ac : [];
  return aircraft.filter((item): item is AdsbCandidate => !!item && typeof item === 'object');
}

async function fetchPosition(
  url: string,
  matches: (item: AdsbCandidate) => boolean,
  fallbackRegistration: string | null,
  get: AdsbGet,
  now: number,
): Promise<IncomingAircraft | null> {
  const response = await get(url, { headers: { Accept: 'application/json' } });
  if (response.status === 204 || response.status === 404) return null;
  if (response.status === 429) throw new Error('ADS-B request limit reached');
  if (response.status < 200 || response.status >= 300) throw new Error(`ADS-B request failed (${response.status})`);
  const item = candidatesFrom(await response.json()).find(matches);
  if (!item || typeof item.lat !== 'number' || typeof item.lon !== 'number' || !Number.isFinite(item.lat) || !Number.isFinite(item.lon)) return null;
  if (item.lat < -90 || item.lat > 90 || item.lon < -180 || item.lon > 180) return null;
  const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null;
  const altitude = item.alt_baro === 'ground' ? null : number(item.alt_baro);
  const registration = typeof item.r === 'string' ? item.r.trim().toUpperCase() || null : fallbackRegistration;
  return {
    registration,
    callsign: typeof item.flight === 'string' ? normalizedCallsign(item.flight) || null : null,
    type: typeof item.t === 'string' ? item.t.trim() || null : null,
    latitude: item.lat,
    longitude: item.lon,
    altitudeFt: altitude,
    groundSpeedKt: number(item.gs),
    trackDeg: number(item.track),
    onGround: item.alt_baro === 'ground',
    verticalRateFpm: number(item.baro_rate) ?? number(item.geom_rate),
    positionAgeSeconds: number(item.seen_pos) ?? number(item.seen),
    fetchedAt: now,
  };
}

export function adsbRegistrationUrl(registration: string): string {
  const normalized = registration.trim().toUpperCase();
  if (!/^[A-Z0-9-]{2,8}$/.test(normalized)) throw new Error('Invalid aircraft registration');
  return `https://api.adsb.lol/v2/reg/${encodeURIComponent(normalized)}`;
}

/** Exact ICAO callsign endpoint. IATA flight numbers must not be passed here. */
export function adsbCallsignUrl(callsign: string): string {
  const normalized = normalizedCallsign(callsign);
  if (!isCallsign(normalized)) throw new Error('Invalid aircraft callsign');
  return `https://api.adsb.lol/v2/callsign/${encodeURIComponent(normalized)}`;
}

export async function fetchIncomingAircraft(
  registration: string,
  get: AdsbGet,
  now = Date.now(),
): Promise<IncomingAircraft | null> {
  const normalized = registration.trim().toUpperCase();
  return fetchPosition(adsbRegistrationUrl(normalized), (candidate) => String(candidate.r ?? '').trim().toUpperCase() === normalized, normalized, get, now);
}

/** Looks up only an exact ICAO callsign match; returns null for no current ADS-B position. */
export async function fetchAircraftByCallsign(
  callsign: string,
  get: AdsbGet,
  now = Date.now(),
): Promise<IncomingAircraft | null> {
  const normalized = normalizedCallsign(callsign);
  return fetchPosition(
    adsbCallsignUrl(normalized),
    (candidate) => normalizedCallsign(typeof candidate.flight === 'string' ? candidate.flight : '') === normalized,
    null,
    get,
    now,
  );
}

/**
 * Resolve a live flight position by registration first. Callsign fallback is used only when no
 * registration is known; this avoids accidentally showing another aircraft in a codeshare.
 */
export function fetchTrackedAircraft(
  query: TrackedAircraftQuery,
  get: AdsbGet,
  now = Date.now(),
): Promise<IncomingAircraft | null> {
  const registration = query.registration?.trim();
  if (registration) return fetchIncomingAircraft(registration, get, now);
  const callsign = query.callsign?.trim();
  if (callsign) return fetchAircraftByCallsign(callsign, get, now);
  return Promise.resolve(null);
}

/** Compare the handset GNSS fix and ADS-B report without replacing either source. */
export function correlateGpsAdsbPosition(
  gps: LatLon & { t: number },
  adsb: Pick<IncomingAircraft, 'latitude' | 'longitude' | 'positionAgeSeconds' | 'fetchedAt'>,
  now = Date.now(),
): GpsAdsbCorrelation {
  const gpsAgeSeconds = Math.max(0, (now - gps.t) / 1000);
  const timeSinceFetchSeconds = Math.max(0, (now - adsb.fetchedAt) / 1000);
  const adsbAgeSeconds = Math.max(0, (adsb.positionAgeSeconds ?? 0) + timeSinceFetchSeconds);
  return {
    separationM: distanceM(gps, { lat: adsb.latitude, lon: adsb.longitude }),
    gpsAgeSeconds,
    adsbAgeSeconds,
    fresh: gpsAgeSeconds <= ADSB_CORRELATION_MAX_AGE_SECONDS && adsbAgeSeconds <= ADSB_CORRELATION_MAX_AGE_SECONDS,
  };
}
