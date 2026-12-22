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

/** Accepts plain HTTP: whoever sends a request there must have the user's agreement first. */
export function normalisePlanarInstanceUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new ProviderError('format', 'Instance URL must be a valid address');
  }
  if (!/^https?:$/.test(url.protocol) || !url.hostname || url.username || url.password || url.search || url.hash) {
    throw new ProviderError('format', 'Instance URL must use HTTPS or HTTP and cannot include credentials or query values');
  }
  return url.toString().replace(/\/+$/, '');
}

/** Addresses to try for what the user typed: without a scheme, HTTPS first and plain HTTP next. */
export function planarInstanceUrls(typed: string): string[] {
  const address = typed.trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(address)) return [normalisePlanarInstanceUrl(address)];
  return [normalisePlanarInstanceUrl(`https://${address}`), normalisePlanarInstanceUrl(`http://${address}`)];
}

/** Whether an address belongs to a home network or a VPN (Tailscale included), as far as its name or number tells. */
export function isPrivateHost(host: string): boolean {
  const name = host.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  const ip = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(name);
  if (ip) {
    const a = Number(ip[1]);
    const b = Number(ip[2]);
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
  }
  if (name.includes(':')) return name === '::1' || /^f[cd]|^fe[89ab]/.test(name);
  return !name.includes('.') || /\.(local|lan|home|internal|localhost|test|home\.arpa|ts\.net)$/.test(name);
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

  const report = envelope.report as FlightStatusReport;
  return {
    ...report,
    provider: 'instance',
    // The source keeps its own terms of use, even through an instance.
    source: String(report.provider ?? ''),
    attribution: { name: attribution.name, url: attribution.url },
  };
}
