/** Shared fixtures for the backend tests: no real network, injected clock. */
import type { BackendConfig } from './config.ts';
import { BackendDatabase } from './database.ts';
import { FlightStatusService } from './status-service.ts';
import { WatchService, type WatchLimits } from './watches.ts';

export const token = 'test-instance-token-with-at-least-32-characters';
export const flightDate = '2026-12-21';
export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;

export function testConfig(overrides: Partial<BackendConfig> = {}): BackendConfig {
  return {
    instanceToken: token,
    aeroDataBoxKey: 'provider-test-key',
    aeroDataBoxGateway: 'direct',
    host: '127.0.0.1',
    port: 3000,
    databasePath: ':memory:',
    rateLimitMax: 60,
    rateLimitWindowMs: 60_000,
    watchLimitPerToken: 20,
    watchLimitTotal: 1000,
    ...overrides,
  };
}

export interface FlightOptions {
  departureAt: number;
  arrivalAt?: number;
  status?: string;
  gate?: string;
  terminal?: string;
  delayMinutes?: number;
  from?: string;
  to?: string;
}

/** An AeroDataBox `/flights/number/...` body with one leg. */
export function flightBody(options: FlightOptions): unknown[] {
  const { departureAt, arrivalAt = departureAt + 2 * HOUR } = options;
  const depEstimated = departureAt + (options.delayMinutes ?? 0) * MINUTE;
  return [{
    number: 'TP 123',
    status: options.status ?? 'Expected',
    lastUpdatedUtc: new Date(departureAt - HOUR).toISOString(),
    departure: {
      airport: { iata: options.from ?? 'LIS', icao: 'LPPT', name: 'Lisbon' },
      scheduledTime: { utc: new Date(departureAt).toISOString(), local: new Date(departureAt).toISOString() },
      revisedTime: { utc: new Date(depEstimated).toISOString(), local: new Date(depEstimated).toISOString() },
      terminal: options.terminal ?? '1',
      gate: options.gate ?? '10',
    },
    arrival: {
      airport: { iata: options.to ?? 'OPO', icao: 'LPPR', name: 'Porto' },
      scheduledTime: { utc: new Date(arrivalAt).toISOString(), local: new Date(arrivalAt).toISOString() },
      revisedTime: { utc: new Date(arrivalAt).toISOString(), local: new Date(arrivalAt).toISOString() },
      terminal: '2',
      gate: 'A1',
    },
    airline: { name: 'Test Air', iata: 'TP', icao: 'TAP' },
  }];
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/** Routes requests to a scripted AeroDataBox and Expo Push Service, and records them. */
export class FakeNetwork {
  providerCalls = 0;
  providerUrls: string[] = [];
  pushes: Array<Record<string, unknown>> = [];
  provider: (url: string) => Response | Promise<Response> = () => jsonResponse([]);
  push: (message: Record<string, unknown>) => Response | Promise<Response> = () =>
    jsonResponse({ data: { status: 'ok', id: 'ticket' } });

  readonly fetch: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.startsWith('https://exp.host')) {
      const message = JSON.parse(String(init?.body)) as Record<string, unknown>;
      this.pushes.push(message);
      return this.push(message);
    }
    this.providerCalls += 1;
    this.providerUrls.push(url);
    return this.provider(url);
  };
}

export function watchHarness(start: number, limits?: WatchLimits) {
  const clock = { now: start };
  const network = new FakeNetwork();
  const database = new BackendDatabase(':memory:');
  const errors: string[] = [];
  const status = new FlightStatusService(testConfig(), database, network.fetch, () => clock.now);
  const watches = new WatchService(database, status, {
    fetcher: network.fetch,
    now: () => clock.now,
    onError: (message) => errors.push(message),
    limits,
  });
  return { clock, network, database, status, watches, errors };
}

export const tp123 = { number: 'TP123', date: flightDate, from: 'LIS', to: 'OPO' };
export const device = (n = 1) => `ExpoPushToken[device${n}abcdef]`;
