/**
 * Flight status of the day with the user's own AeroDataBox key (J3, BYOK): no key ships with
 * the app, requests go straight from the device to the chosen gateway. Built from the official
 * OpenAPI specs (FlightContract, FlightAirportMovementContract, DateTimeContract). Free-plan
 * content requires attribution with a link to AeroDataBox, and may be cached at most 7 days.
 */
import type { FlightEndpoint, FlightStatus } from './model.ts';
import type { StatusProviderId } from './status-provider.ts';

export type AeroDataBoxGateway = 'rapidapi' | 'apimarket' | 'direct';
export const AERODATABOX_GATEWAYS: readonly AeroDataBoxGateway[] = ['rapidapi', 'apimarket', 'direct'];
export const AERODATABOX_URL = 'https://aerodatabox.com';

export const AERODATABOX_GATEWAY_CONFIG: Record<AeroDataBoxGateway, { base: string; headers: (key: string) => Record<string, string> }> = {
  rapidapi: {
    base: 'https://aerodatabox.p.rapidapi.com',
    headers: (key) => ({ 'X-RapidAPI-Key': key, 'X-RapidAPI-Host': 'aerodatabox.p.rapidapi.com' }),
  },
  apimarket: { base: 'https://prod.api.market/api/v1/aedbx/aerodatabox', headers: (key) => ({ 'x-api-market-key': key }) },
  direct: { base: 'https://api.aerodatabox.com', headers: (key) => ({ 'X-Api-Key': key }) },
};

export interface ProviderEndpoint extends FlightEndpoint {
  iata: string | null;
  name: string | null;
  /** Wall-clock time at the airport ("HH:MM"), scheduled and best estimate. */
  scheduledLocal: string | null;
  estimatedLocal: string | null;
}

export interface FlightStatusReport {
  provider: StatusProviderId;
  /** Attribution supplied by a self-hosted instance, when it proxies a data provider. */
  attribution?: { name: string; url: string };
  /** Who the data comes from when `provider` is an instance. */
  source?: string;
  number: string;
  carrierIata: string | null;
  carrierIcao: string | null;
  airline: string | null;
  status: FlightStatus;
  /** Provider's own status word, kept for display and debugging. */
  rawStatus: string;
  departure: ProviderEndpoint;
  arrival: ProviderEndpoint;
  aircraft: { registration: string | null; modelName: string | null; icao24?: string | null } | null;
  /** The provider's own ids of this flight and of the one its aircraft flies before it. */
  refs?: { flight: string | null; inbound: string | null };
  /** Departure delay from the best estimate (minutes, negative = early), or null. */
  delayMinutes: number | null;
  /** Arrival delay from the best estimate (minutes, negative = early), or null. */
  arrivalDelayMinutes: number | null;
  /** The provider says the flight may be cancelled, without confirming it. */
  mayBeCancelled: boolean;
  /** Departure gate announced before the current one (see `withFormerGate`); never sent by a provider. */
  formerGate?: string | null;
  /** Who saw it land when its provider did not say so (see `withSeenLanding`); never sent by a provider. */
  landingSeenBy?: string;
  /** When the provider last updated this flight (ISO), and when we fetched it (ms). */
  updatedAt: string;
  fetchedAt: number;
}

export class ProviderError extends Error {
  override name = 'ProviderError';
  readonly kind: 'auth' | 'quota' | 'http' | 'format';
  constructor(kind: ProviderError['kind'], message: string) {
    super(message);
    this.kind = kind;
  }
}

export function aeroDataBoxRequest(
  gateway: AeroDataBoxGateway,
  key: string,
  flightNumber: string,
  date: string,
): { url: string; headers: Record<string, string> } {
  const g = AERODATABOX_GATEWAY_CONFIG[gateway];
  const number = flightNumber.replace(/\s+/g, '').toUpperCase();
  return {
    url: `${g.base}/flights/number/${encodeURIComponent(number)}/${date}?withAircraftImage=false&withLocation=false&dateLocalRole=Departure`,
    headers: { Accept: 'application/json', ...g.headers(key.trim()) },
  };
}

const STATUS: Record<string, FlightStatus> = {
  Unknown: 'unknown',
  Expected: 'scheduled',
  CheckIn: 'on_time',
  Boarding: 'boarding',
  GateClosed: 'boarding',
  Departed: 'departed',
  EnRoute: 'airborne',
  Approaching: 'airborne',
  Delayed: 'delayed',
  Arrived: 'arrived',
  Canceled: 'cancelled',
  // "Uncertain, may be cancelled": not a firm cancellation (see mayBeCancelled).
  CanceledUncertain: 'unknown',
  Diverted: 'diverted',
};

interface RawTime {
  utc?: string;
  local?: string;
}
interface RawMovement {
  airport?: { icao?: string | null; iata?: string | null; name?: string };
  scheduledTime?: RawTime;
  revisedTime?: RawTime;
  predictedTime?: RawTime;
  runwayTime?: RawTime;
  terminal?: string | null;
  checkInDesk?: string | null;
  gate?: string | null;
  baggageBelt?: string | null;
}
export interface RawAeroDataBoxFlight {
  number?: string;
  status?: string;
  lastUpdatedUtc?: string;
  codeshareStatus?: string;
  departure?: RawMovement;
  arrival?: RawMovement;
  airline?: { name?: string; iata?: string | null; icao?: string | null };
  aircraft?: { reg?: string | null; modeS?: string | null; model?: string | null };
  location?: RawLocation | null;
}
interface RawLocation {
  lat?: number;
  lon?: number;
  altitude?: { feet?: number };
  groundSpeed?: { kt?: number };
  trueTrack?: { deg?: number };
  reportedAtUtc?: string;
}

/** AeroDataBox dates look like "2026-12-20 09:30Z" or "2026-12-20 10:30+01:00": normalise to ISO. */
export function normaliseTime(s: string | undefined | null): string | null {
  if (!s) return null;
  const iso = s.trim().replace(' ', 'T');
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

const clock = (local: string | undefined | null) => (local ? (/[T ](\d{2}:\d{2})/.exec(local)?.[1] ?? null) : null);
const blank = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);

const DEPARTED = new Set<FlightStatus>(['departed', 'airborne', 'landed', 'arrived', 'diverted']);

function endpoint(m: RawMovement | undefined, moved: boolean, side: 'departure' | 'arrival'): ProviderEndpoint {
  const scheduled = normaliseTime(m?.scheduledTime?.utc);
  const runway = normaliseTime(m?.runwayTime?.utc);
  const revised = normaliseTime(m?.revisedTime?.utc);
  // Nobody reaches the gate before touching down: such a revised time was never brought up to date.
  const stale = side === 'arrival' && runway !== null && revised !== null && Date.parse(revised) < Date.parse(runway);
  const estimatedRaw = stale ? m?.runwayTime : (m?.revisedTime ?? m?.predictedTime);
  const estimated = normaliseTime(estimatedRaw?.utc);
  return {
    airport: blank(m?.airport?.icao) ?? '',
    iata: blank(m?.airport?.iata),
    name: blank(m?.airport?.name),
    terminal: blank(m?.terminal),
    gate: blank(m?.gate),
    checkInDesk: blank(m?.checkInDesk),
    baggageBelt: blank(m?.baggageBelt),
    // Once the movement happened, the revised time is the actual one; a predicted time never is.
    gateTime: { scheduled, estimated, actual: moved && !stale ? revised : null },
    runwayTime: { scheduled: null, estimated: null, actual: runway },
    scheduledLocal: clock(m?.scheduledTime?.local),
    estimatedLocal: clock(estimatedRaw?.local),
  };
}

const sameAirport = (m: RawMovement | undefined, code: string | null | undefined) =>
  !code || (!!m?.airport && (m.airport.iata?.toUpperCase() === code.toUpperCase() || m.airport.icao?.toUpperCase() === code.toUpperCase()));

/**
 * The flight of the response matching the expected route (a number can fly several legs a day),
 * preferring the operating carrier's record over codeshares; null when none matches.
 */
export function parseAeroDataBox(body: unknown, match: { from?: string | null; to?: string | null } = {}, fetchedAt = Date.now()): FlightStatusReport | null {
  if (!Array.isArray(body)) throw new ProviderError('format', 'unexpected AeroDataBox response');
  const flights = (body as RawAeroDataBoxFlight[])
    .filter((f) => f && sameAirport(f.departure, match.from) && sameAirport(f.arrival, match.to))
    .sort((a, b) => Number(b.codeshareStatus === 'IsOperator') - Number(a.codeshareStatus === 'IsOperator'));
  return flights[0] ? aeroDataBoxReport(flights[0], fetchedAt) : null;
}

export function aeroDataBoxReport(f: RawAeroDataBoxFlight, fetchedAt: number): FlightStatusReport {
  const status = STATUS[f.status ?? 'Unknown'] ?? 'unknown';
  const departure = endpoint(f.departure, DEPARTED.has(status), 'departure');
  const arrival = endpoint(f.arrival, status === 'arrived', 'arrival');
  const delay = (e: ProviderEndpoint) =>
    e.gateTime.scheduled && e.gateTime.estimated ? Math.round((Date.parse(e.gateTime.estimated) - Date.parse(e.gateTime.scheduled)) / 60_000) : null;
  return {
    provider: 'aerodatabox',
    number: (f.number ?? '').replace(/\s+/g, ' ').trim(),
    carrierIata: blank(f.airline?.iata),
    carrierIcao: blank(f.airline?.icao),
    airline: blank(f.airline?.name),
    status,
    rawStatus: f.status ?? 'Unknown',
    departure,
    arrival,
    aircraft: f.aircraft && (f.aircraft.reg || f.aircraft.model) ? { registration: blank(f.aircraft.reg), modelName: blank(f.aircraft.model), icao24: blank(f.aircraft.modeS)?.toLowerCase() ?? null } : null,
    delayMinutes: delay(departure),
    arrivalDelayMinutes: delay(arrival),
    mayBeCancelled: f.status === 'CanceledUncertain',
    updatedAt: normaliseTime(f.lastUpdatedUtc) ?? new Date(fetchedAt).toISOString(),
    fetchedAt,
  };
}

export type StatusFetch = (url: string, init: { headers: Record<string, string> }) => Promise<{ status: number; json(): Promise<unknown> }>;

export function assertAeroDataBoxOk(status: number): void {
  if (status === 401 || status === 403) throw new ProviderError('auth', `AeroDataBox rejected the key (HTTP ${status})`);
  if (status === 429) throw new ProviderError('quota', 'AeroDataBox quota or rate limit reached (HTTP 429)');
  if (status < 200 || status >= 300) throw new ProviderError('http', `AeroDataBox HTTP ${status}`);
}

/** Fetch and parse; null when the provider knows no such flight on that day. */
export async function fetchAeroDataBoxStatus(
  options: { gateway: AeroDataBoxGateway; key: string; flightNumber: string; date: string; from?: string | null; to?: string | null },
  get: StatusFetch,
): Promise<FlightStatusReport | null> {
  const { url, headers } = aeroDataBoxRequest(options.gateway, options.key, options.flightNumber, options.date);
  const res = await get(url, { headers });
  if (res.status === 204 || res.status === 404) return null;
  assertAeroDataBoxOk(res.status);
  return parseAeroDataBox(await res.json(), { from: options.from, to: options.to });
}
