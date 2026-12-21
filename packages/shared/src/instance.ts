import { ProviderError, type FlightStatusReport, type StatusFetch } from './aerodatabox.ts';

export interface PlanarInstanceStatusQuery {
  instanceUrl?: string;
  key: string;
  flightNumber: string;
  date: string;
  from?: string | null;
  to?: string | null;
}

export interface PlanarInstanceAttribution {
  name: string;
  url: string;
}

export function normalisePlanarInstanceUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new ProviderError('format', 'Instance URL must be a valid HTTPS address');
  }
  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password || url.search || url.hash) {
    throw new ProviderError('format', 'Instance URL must use HTTPS and cannot include credentials or query values');
  }
  return url.toString().replace(/\/+$/, '');
}

/** Makes the authenticated status request and preserves the instance's provider attribution. */
export async function fetchPlanarInstanceStatus(query: PlanarInstanceStatusQuery, get: StatusFetch): Promise<FlightStatusReport | null> {
  const instanceUrl = normalisePlanarInstanceUrl(query.instanceUrl ?? '');
  const number = query.flightNumber.replace(/\s+/g, '').toUpperCase();
  const from = query.from?.trim().toUpperCase();
  const to = query.to?.trim().toUpperCase();
  if (!/^[A-Z0-9]{2,12}$/.test(number) || !/^\d{4}-\d{2}-\d{2}$/.test(query.date) || !from || !to) {
    throw new ProviderError('format', 'Flight number, date, departure, and arrival are required');
  }
  if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) throw new ProviderError('format', 'Airport codes must contain three letters');

  const path = `/v1/flights/${encodeURIComponent(number)}/${query.date}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  const response = await get(`${instanceUrl}${path}`, { headers: { Accept: 'application/json', Authorization: `Bearer ${query.key.trim()}` } });
  if (response.status === 404) return null;
  if (response.status === 401) throw new ProviderError('auth', 'The Planar instance rejected its token');
  if (response.status === 429) throw new ProviderError('quota', 'The Planar instance rate limit was reached');
  if (response.status === 400) throw new ProviderError('format', 'The Planar instance rejected the flight query');
  if (response.status < 200 || response.status >= 300) throw new ProviderError('http', `Planar instance returned ${response.status}`);

  const body: unknown = await response.json();
  if (!body || typeof body !== 'object') throw new ProviderError('format', 'The Planar instance returned an invalid response');
  const envelope = body as { report?: unknown; attribution?: unknown };
  if (!envelope.report || typeof envelope.report !== 'object' || !envelope.attribution || typeof envelope.attribution !== 'object') {
    throw new ProviderError('format', 'The Planar instance response is missing its report or attribution');
  }
  const attribution = envelope.attribution as Partial<PlanarInstanceAttribution>;
  if (typeof attribution.name !== 'string' || typeof attribution.url !== 'string') {
    throw new ProviderError('format', 'The Planar instance returned invalid provider attribution');
  }
  try {
    if (new URL(attribution.url).protocol !== 'https:') throw new Error('insecure attribution');
  } catch {
    throw new ProviderError('format', 'The Planar instance returned an invalid provider attribution URL');
  }

  return {
    ...(envelope.report as FlightStatusReport),
    provider: 'instance',
    attribution: { name: attribution.name, url: attribution.url },
  };
}
