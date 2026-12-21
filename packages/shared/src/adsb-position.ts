/** Live position of the aircraft operating a flight, from the public adsb.lol registration endpoint. */
export interface IncomingAircraft {
  registration: string;
  callsign: string | null;
  type: string | null;
  latitude: number;
  longitude: number;
  altitudeFt: number | null;
  groundSpeedKt: number | null;
  trackDeg: number | null;
  positionAgeSeconds: number | null;
  fetchedAt: number;
}

export function adsbRegistrationUrl(registration: string): string {
  const normalized = registration.trim().toUpperCase();
  if (!/^[A-Z0-9-]{2,8}$/.test(normalized)) throw new Error('Invalid aircraft registration');
  return `https://api.adsb.lol/v2/reg/${encodeURIComponent(normalized)}`;
}

export async function fetchIncomingAircraft(
  registration: string,
  get: (url: string, init: { headers: Record<string, string> }) => Promise<{ status: number; json(): Promise<unknown> }>,
  now = Date.now(),
): Promise<IncomingAircraft | null> {
  const response = await get(adsbRegistrationUrl(registration), { headers: { Accept: 'application/json' } });
  if (response.status === 204 || response.status === 404) return null;
  if (response.status === 429) throw new Error('ADS-B request limit reached');
  if (response.status < 200 || response.status >= 300) throw new Error(`ADS-B request failed (${response.status})`);
  const body = await response.json();
  const aircraft = body && typeof body === 'object' && Array.isArray((body as { ac?: unknown }).ac) ? (body as { ac: unknown[] }).ac : [];
  const normalized = registration.trim().toUpperCase();
  const candidates = aircraft.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object');
  const item = candidates.find((candidate) => String(candidate.r ?? '').trim().toUpperCase() === normalized);
  if (!item || typeof item.lat !== 'number' || typeof item.lon !== 'number' || !Number.isFinite(item.lat) || !Number.isFinite(item.lon)) return null;
  const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null;
  const altitude = item.alt_baro === 'ground' ? null : number(item.alt_baro);
  return {
    registration: normalized,
    callsign: typeof item.flight === 'string' ? item.flight.trim() || null : null,
    type: typeof item.t === 'string' ? item.t.trim() || null : null,
    latitude: item.lat,
    longitude: item.lon,
    altitudeFt: altitude,
    groundSpeedKt: number(item.gs),
    trackDeg: number(item.track),
    positionAgeSeconds: number(item.seen_pos) ?? number(item.seen),
    fetchedAt: now,
  };
}
