/** Latest airport METAR and TAF from the public Aviation Weather Center Data API. */
import { decodeMetar, decodeTaf, type DecodedMetar, type DecodedTaf, type WeatherLanguage } from './aviation-weather.ts';

export const AWC_DATA_API = 'https://aviationweather.gov/api/data';
export const AWC_USER_AGENT = 'Planar/0.1.0 (mobile)';

export interface AviationWeatherReport<TDecoded> {
  /** Raw report string from the AWC `rawOb` or `rawTAF` JSON property. */
  raw: string;
  decoded: TDecoded;
}

export interface AviationWeatherSnapshot {
  icaoId: string;
  metar: AviationWeatherReport<DecodedMetar> | null;
  taf: AviationWeatherReport<DecodedTaf> | null;
}

export type AviationWeatherProduct = 'metar' | 'taf';
export type AviationWeatherErrorKind = 'invalid_station' | 'http' | 'format';

export class AviationWeatherError extends Error {
  override name = 'AviationWeatherError';
  readonly kind: AviationWeatherErrorKind;
  readonly status?: number;

  constructor(kind: AviationWeatherErrorKind, message: string, status?: number) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}

export interface AviationWeatherResponse {
  status: number;
  json(): Promise<unknown>;
}

export type AviationWeatherFetch = (
  url: string,
  init: { headers: Record<string, string> },
) => Promise<AviationWeatherResponse>;

interface RawAviationWeatherSnapshot {
  icaoId: string;
  rawMetar: string | null;
  rawTaf: string | null;
}

const CACHE_TTL_MS = 5 * 60_000;
const CACHE_LIMIT = 64;
const rawReportCache = new Map<string, { expiresAt: number; snapshot: RawAviationWeatherSnapshot }>();

function stationId(value: string): string {
  const normalized = value.trim().toUpperCase();
  if (!/^[A-Z]{4}$/.test(normalized)) {
    throw new AviationWeatherError('invalid_station', 'Aviation weather requires a four-letter ICAO station code');
  }
  return normalized;
}

export function aviationWeatherUrl(product: AviationWeatherProduct, icao: string): string {
  const id = stationId(icao);
  return `${AWC_DATA_API}/${product}?ids=${encodeURIComponent(id)}&format=json`;
}

function apiErrorText(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const record = body as Record<string, unknown>;
  const message = typeof record.error === 'string'
    ? record.error
    : typeof record.message === 'string'
      ? record.message
      : null;
  return message?.trim() || null;
}

async function requestProduct(
  product: AviationWeatherProduct,
  icao: string,
  get: AviationWeatherFetch,
): Promise<string | null> {
  const response = await get(aviationWeatherUrl(product, icao), {
    headers: {
      Accept: 'application/json',
      'User-Agent': AWC_USER_AGENT,
    },
  });
  if (response.status === 204) return null;
  if (response.status < 200 || response.status >= 300) {
    let detail: string | null = null;
    try {
      detail = apiErrorText(await response.json());
    } catch {
      // Some HTTP errors are returned without a JSON body.
    }
    throw new AviationWeatherError(
      'http',
      `AWC ${product.toUpperCase()} request failed with HTTP ${response.status}${detail ? `: ${detail}` : ''}`,
      response.status,
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new AviationWeatherError('format', `AWC ${product.toUpperCase()} response was not valid JSON`);
  }

  if (!Array.isArray(body)) {
    throw new AviationWeatherError('format', `AWC ${product.toUpperCase()} response must be a JSON array`);
  }

  const id = stationId(icao);
  const field = product === 'metar' ? 'rawOb' : 'rawTAF';
  const report = body.find((entry): entry is Record<string, unknown> => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
    const record = entry as Record<string, unknown>;
    return typeof record.icaoId === 'string' && record.icaoId.toUpperCase() === id;
  });
  if (!report) return null;
  const raw = report[field];
  if (typeof raw !== 'string') {
    throw new AviationWeatherError('format', `AWC ${product.toUpperCase()} response for ${id} is missing ${field}`);
  }
  return raw.trim() || null;
}

/**
 * Fetch the latest METAR and TAF in parallel. AWC returns 204 when a valid station has no
 * current report; that product is `null` while HTTP and response-format errors are thrown.
 */
export async function fetchAviationWeather(
  icao: string,
  options: { language?: WeatherLanguage; get?: AviationWeatherFetch } = {},
): Promise<AviationWeatherSnapshot> {
  const id = stationId(icao);
  const get = options.get ?? fetch;
  const language = options.language ?? 'en';
  const now = Date.now();
  let raw = options.get ? undefined : rawReportCache.get(id);
  if (raw && raw.expiresAt <= now) {
    rawReportCache.delete(id);
    raw = undefined;
  }
  let snapshot = raw?.snapshot;
  if (!snapshot) {
    const [rawMetar, rawTaf] = await Promise.all([
      requestProduct('metar', id, get),
      requestProduct('taf', id, get),
    ]);
    snapshot = { icaoId: id, rawMetar, rawTaf };
    if (!options.get) {
      rawReportCache.delete(id);
      rawReportCache.set(id, { expiresAt: now + CACHE_TTL_MS, snapshot });
      if (rawReportCache.size > CACHE_LIMIT) {
        const oldest = rawReportCache.keys().next().value;
        if (oldest !== undefined) rawReportCache.delete(oldest);
      }
    }
  }
  return {
    icaoId: id,
    metar: snapshot.rawMetar ? { raw: snapshot.rawMetar, decoded: decodeMetar(snapshot.rawMetar, language) } : null,
    taf: snapshot.rawTaf ? { raw: snapshot.rawTaf, decoded: decodeTaf(snapshot.rawTaf, language) } : null,
  };
}
