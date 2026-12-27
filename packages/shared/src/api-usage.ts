/**
 * What the user's own API keys have consumed, counted request by request and corrected by what the
 * providers say themselves, so that the app stops before a paid quota is passed.
 *
 * FlightAware bills dollars per "result set" (a page), AeroDataBox counts units, AirLabs requests.
 * Prices read on the providers' pages on 2026-12-27.
 */
import { ProviderError } from './aerodatabox.ts';
import type { StatusProviderId } from './status-provider.ts';

export type MeteredProvider = Exclude<StatusProviderId, 'instance'>;

/** Monthly limit when neither the user nor the provider gave one: what each free plan offers. */
export const DEFAULT_CAP: Record<MeteredProvider, number> = { flightaware: 5, aerodatabox: 400, airlabs: 1000 };
/** Limits offered to the user: the AeroDataBox ones are its plans. */
export const CAP_CHOICES: Record<MeteredProvider, readonly number[]> = {
  flightaware: [1, 2, 5, 10, 20, 50],
  aerodatabox: [400, 5_000, 15_000, 50_000, 150_000],
  airlabs: [1_000, 5_000, 25_000, 100_000],
};

const FLIGHTAWARE_PRICES: readonly (readonly [pattern: RegExp, dollars: number])[] = [
  [/\/account\/usage/, 0],
  [/\/history\/flights\/[^/]+\/track/, 0.06],
  [/\/history\/flights\//, 0.02],
  [/\/flights\/[^/]+\/position/, 0.01],
  [/\/flights\/[^/]+\/track/, 0.012],
  [/\/flights\/[^/]+$/, 0.005],
];
/** Schedules cost this; also assumed for anything not listed. */
const FLIGHTAWARE_OTHER = 0.02;

/** Cost of one request, in the provider's own unit, for a single page of answers. */
export function requestCost(provider: MeteredProvider, url: string): number {
  if (provider === 'airlabs') return 1;
  // Every AeroDataBox request of the app is a "tier 2" one.
  if (provider === 'aerodatabox') return 2;
  const path = url.split('?')[0]!;
  return FLIGHTAWARE_PRICES.find(([pattern]) => pattern.test(path))?.[1] ?? FLIGHTAWARE_OTHER;
}

export interface ApiUsage {
  /** Month counted, "YYYY-MM" in UTC. */
  month: string;
  /** Dollars, units or requests used, the highest of our count and the provider's. */
  used: number;
  requests: number;
  /** Quota of the plan, when the provider's answers give it. */
  limit: number | null;
  /** When the provider starts counting again (ms), when it says so. */
  resetAt: number | null;
}

const monthOf = (now: number) => new Date(now).toISOString().slice(0, 7);

/** The usage as of now: back to zero in a new month, or after the reset the provider announced. */
export function currentUsage(usage: ApiUsage | undefined, now: number): ApiUsage {
  const over = !usage || (usage.resetAt !== null ? now >= usage.resetAt : usage.month !== monthOf(now));
  return over ? { month: monthOf(now), used: 0, requests: 0, limit: usage?.limit ?? null, resetAt: null } : usage;
}

/** Counts a request about to leave. Tiny sums of dollars are rounded, or they drift. */
export function addUsage(usage: ApiUsage | undefined, cost: number, now: number): ApiUsage {
  const current = currentUsage(usage, now);
  return { ...current, used: Math.max(0, Math.round((current.used + cost) * 1e4) / 1e4), requests: Math.max(0, current.requests + Math.sign(cost || 1)) };
}

export interface QuotaHeaders {
  limit: number;
  remaining: number;
  resetAt: number | null;
}

/** RapidAPI tells the plan's quota on every answer, per billing object; AeroDataBox bills units. */
export function quotaFromHeaders(headers: ReadonlyMap<string, string>, now: number): QuotaHeaders | null {
  const number = (name: string) => {
    const text = headers.get(name);
    const value = text ? Number(text) : NaN;
    return Number.isFinite(value) && value >= 0 ? value : null;
  };
  // The "requests" object is not what AeroDataBox charges: its own one is, whatever its name.
  for (const name of headers.keys()) {
    const object = /^x-ratelimit-(.*unit.*)-remaining$/.exec(name)?.[1];
    if (!object) continue;
    const limit = number(`x-ratelimit-${object}-limit`);
    const remaining = number(name);
    const reset = number(`x-ratelimit-${object}-reset`);
    if (limit === null || remaining === null || limit <= 0) continue;
    return { limit, remaining, resetAt: reset ? now + reset * 1000 : null };
  }
  return null;
}

export function applyQuota(usage: ApiUsage | undefined, quota: QuotaHeaders, now: number): ApiUsage {
  const current = currentUsage(usage, now);
  // Other devices with the same key count too: the provider is right.
  return { ...current, used: Math.max(0, quota.limit - quota.remaining), limit: quota.limit, resetAt: quota.resetAt };
}

/** Total of the month from FlightAware's account page, null when the answer has no such figure. */
export function parseFlightAwareUsage(json: unknown): number | null {
  const cost = (json as { total_cost?: unknown } | null)?.total_cost;
  return typeof cost === 'number' && Number.isFinite(cost) && cost >= 0 ? cost : null;
}

/** The limit that applies: the user's own, never above the quota the provider gives. */
export function usageCap(provider: MeteredProvider, chosen: number | undefined, usage: ApiUsage | undefined): number {
  const plan = usage?.limit ?? null;
  return Math.min(chosen ?? plan ?? DEFAULT_CAP[provider], plan ?? Infinity);
}

/** The month's limit is reached: the request was not sent. */
export class BudgetError extends ProviderError {
  override name = 'BudgetError';
  constructor(provider: MeteredProvider) {
    super('quota', `${provider} monthly limit reached`);
  }
}
