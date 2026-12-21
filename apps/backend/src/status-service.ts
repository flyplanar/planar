import { createHash } from 'node:crypto';
import { fetchAeroDataBoxStatus, type FlightStatusReport, type StatusFetch, ProviderError } from '@planar/shared';
import type { BackendConfig } from './config.ts';
import type { BackendDatabase, FlightQuery } from './database.ts';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

/** How long a "flight not found" answer is reused before asking the provider again. */
export const NOT_FOUND_TTL_MS = 30 * MINUTE;

const TERMINAL = new Set(['arrived', 'landed', 'cancelled', 'diverted']);
const MOVING = new Set(['boarding', 'departed', 'airborne']);

export interface StatusResult {
  report: FlightStatusReport | null;
  /** Served from the cache without calling the provider. */
  cached: boolean;
  /** Served from the cache past its freshness TTL because the provider failed. */
  stale: boolean;
  /** When this answer was fetched from the provider. */
  fetchedAt: number;
}

export interface StatusOptions {
  /** Reuse a cached answer at most this old; defaults to the phase-dependent freshness TTL. */
  maxAgeMs?: number;
  /** On a transient provider failure, serve an expired (but retained) cached report. */
  allowStale?: boolean;
}

const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) : Number.NaN);

/**
 * How long a cached answer stays fresh enough to serve, by flight phase: minutes around
 * departure and in flight, hours for flights days ahead or already finished.
 */
export function freshnessTtl(report: FlightStatusReport | null, now: number): number {
  if (!report) return NOT_FOUND_TTL_MS;
  if (TERMINAL.has(report.status)) return 6 * HOUR;
  if (MOVING.has(report.status)) return 5 * MINUTE;
  const departure = time(report.departure.gateTime.estimated ?? report.departure.gateTime.scheduled);
  const arrival = time(report.arrival.gateTime.estimated ?? report.arrival.gateTime.scheduled);
  if (!Number.isFinite(departure)) return 30 * MINUTE;
  const untilDeparture = departure - now;
  if (untilDeparture <= 3 * HOUR) {
    // Past the expected arrival without a confirmed landing: the data rarely moves any more.
    if (Number.isFinite(arrival) && now > arrival + 2 * HOUR) return 30 * MINUTE;
    return 5 * MINUTE;
  }
  if (untilDeparture <= 24 * HOUR) return 30 * MINUTE;
  if (untilDeparture <= 72 * HOUR) return 3 * HOUR;
  return 12 * HOUR;
}

export function statusCacheKey(gateway: string, query: FlightQuery): string {
  return createHash('sha256').update([gateway, query.number, query.date, query.from, query.to].join('|')).digest('hex');
}

function isTransient(error: unknown): boolean {
  return !(error instanceof ProviderError) || error.kind === 'quota' || error.kind === 'http';
}

export class FlightStatusService {
  private readonly config: BackendConfig;
  private readonly database: BackendDatabase;
  private readonly fetcher: typeof fetch;
  private readonly now: () => number;

  constructor(
    config: BackendConfig,
    database: BackendDatabase,
    fetcher: typeof fetch = fetch,
    now: () => number = Date.now,
  ) {
    this.config = config;
    this.database = database;
    this.fetcher = fetcher;
    this.now = now;
  }

  cacheKey(query: FlightQuery): string {
    return statusCacheKey(this.config.aeroDataBoxGateway, query);
  }

  async getStatus(query: FlightQuery, options: StatusOptions = {}): Promise<StatusResult> {
    const key = this.cacheKey(query);
    const now = this.now();
    const entry = this.database.getCacheEntry(key, now);
    if (entry) {
      const ttl = options.maxAgeMs ?? freshnessTtl(entry.report, now);
      if (now - entry.cachedAt <= ttl) return { report: entry.report, cached: true, stale: false, fetchedAt: entry.cachedAt };
    }

    const get: StatusFetch = async (url, init) => {
      const response = await this.fetcher(url, { headers: init.headers, signal: AbortSignal.timeout(15_000) });
      return { status: response.status, json: () => response.json() as Promise<unknown> };
    };
    let report: FlightStatusReport | null;
    try {
      report = await fetchAeroDataBoxStatus({
        gateway: this.config.aeroDataBoxGateway,
        key: this.config.aeroDataBoxKey,
        flightNumber: query.number,
        date: query.date,
        from: query.from,
        to: query.to,
      }, get);
    } catch (error) {
      if (options.allowStale && entry?.report && isTransient(error)) {
        return { report: entry.report, cached: true, stale: true, fetchedAt: entry.cachedAt };
      }
      throw error;
    }
    const fetchedAt = this.now();
    if (report) report = { ...report, fetchedAt };
    this.database.setCacheEntry(key, report, fetchedAt);
    return { report, cached: false, stale: false, fetchedAt };
  }
}

export function providerHttpStatus(error: unknown): { status: number; code: string; message: string } {
  if (error instanceof ProviderError) {
    if (error.kind === 'auth') return { status: 502, code: 'provider_auth_failed', message: 'Flight data provider rejected its configured key' };
    if (error.kind === 'quota') return { status: 429, code: 'provider_rate_limited', message: 'Flight data provider rate limit reached' };
    if (error.kind === 'format') return { status: 502, code: 'provider_invalid_response', message: 'Flight data provider returned an invalid response' };
    return { status: 502, code: 'provider_error', message: 'Flight data provider request failed' };
  }
  return { status: 502, code: 'provider_unavailable', message: 'Flight data provider is unavailable' };
}
