/**
 * Flight-status providers the user can bring a key for (J3, BYOK). One provider per flight, shown
 * with its attribution: FlightAware forbids merging its data with another real-time source.
 */
export type StatusProviderId = 'aerodatabox' | 'flightaware' | 'airlabs' | 'instance';
export const STATUS_PROVIDERS: readonly StatusProviderId[] = ['aerodatabox', 'flightaware', 'airlabs', 'instance'];

export interface StatusProviderInfo {
  /** Display name, also the attribution text. */
  name: string;
  /** Link shown with the attribution. */
  url: string;
  /** Where to get a key. */
  signupUrl: string;
  /** Longest time the provider's raw content may be kept (ms). */
  maxCacheMs: number;
}

const DAY = 24 * 3600_000;

/** FlightAware does not let its data be combined with another live source, directly or through an instance. */
export function allowsOtherLiveSources(report: { provider: StatusProviderId; source?: string } | null | undefined): boolean {
  return report?.provider !== 'flightaware' && report?.source !== 'flightaware';
}

/** Name to credit next to data taken from a report. */
export function statusSourceName(report: { provider: StatusProviderId; attribution?: { name: string } }): string {
  return report.attribution?.name ?? STATUS_PROVIDER_INFO[report.provider]?.name ?? '';
}

export const STATUS_PROVIDER_INFO: Record<StatusProviderId, StatusProviderInfo> = {
  // Free-plan terms: visible link to AeroDataBox, raw cache ≤ 7 days.
  aerodatabox: { name: 'AeroDataBox', url: 'https://aerodatabox.com', signupUrl: 'https://rapid.aerodatabox.com/pricing', maxCacheMs: 7 * DAY },
  // AeroAPI Personal tier: personal use only, raw data ≤ 30 days; kept to 7 days like the others.
  flightaware: {
    name: 'FlightAware',
    url: 'https://www.flightaware.com',
    signupUrl: 'https://www.flightaware.com/commercial/aeroapi/',
    maxCacheMs: 7 * DAY,
  },
  // No published retention terms: same 7 days.
  airlabs: { name: 'AirLabs', url: 'https://airlabs.co', signupUrl: 'https://airlabs.co/signup?package=free', maxCacheMs: 7 * DAY },
  // The actual provider attribution is supplied by the self-hosted instance in each report.
  instance: { name: 'Planar Instance', url: 'https://github.com/planarair/planar', signupUrl: '', maxCacheMs: 7 * DAY },
};
