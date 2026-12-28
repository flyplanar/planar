/**
 * Today's status of a flight from the user's own key (BYOK): AeroDataBox, FlightAware AeroAPI or
 * AirLabs. Each key is kept in the OS keychain / keystore (not in the settings file) and only sent
 * to its provider (for AeroDataBox, to the gateway the user chose: RapidAPI, API.Market or
 * AeroDataBox itself).
 *
 * One source at a time: only the provider chosen in Settings is asked, never another one in its place.
 */
import {
  BudgetError,
  fetchFlightStatus,
  FLIGHTAWARE_BASE,
  LAUNCH_INTERVAL_MS,
  localDateString,
  ProviderError,
  providersFor,
  refreshInterval,
  type AeroDataBoxGateway,
  type FlightStatusReport,
  type StatusFetch,
  type StatusProviderId,
  STATUS_PROVIDERS,
} from '@planar/shared';
import * as SecureStore from 'expo-secure-store';
import { flightPlacesOf, saveFlightPlaces, type FlightRow } from '@/db/flights';
import { saveFlightStatus } from '@/db/flight-status';
import { lastStatusAttempt, noteStatusAttempt, retryUnknownHistory } from '@/db/refresh-state';
import { flightsChanged } from '@/flights/activity';
import { getPlanarInstanceCredentials } from './instance';
import { lookForLanding } from './landing';
import { correctUsage, forgetUsage, isOverBudget, readInstanceUsage, refund, spend, syncFlightAwareUsage } from './usage';
import { useSettings } from '@/settings/store';
import { syncNextFlightWidget } from '@/widgets/sync';
import { NetworkRequestError, requestWithTimeout } from '@/network/request';

/** One secure-store entry per provider, so switching provider keeps the other keys. */
const keyName = (provider: StatusProviderId) => `planar.${provider}.key`;
const current = () => useSettings.getState().statusProvider;
const TIMEOUT_MS = 20_000;

export const getStatusKey = (provider: StatusProviderId = current()) => SecureStore.getItemAsync(keyName(provider));
export async function setStatusKey(key: string, provider: StatusProviderId = current()): Promise<void> {
  const previous = await getStatusKey(provider).catch(() => null);
  await SecureStore.setItemAsync(keyName(provider), key.trim());
  if (provider !== 'instance' && previous && previous !== key.trim()) forgetUsage(provider);
  restingUntil.delete(provider);
  await retryUnknownHistory().catch(() => undefined);
}
export async function clearStatusKey(provider: StatusProviderId = current()): Promise<void> {
  await SecureStore.deleteItemAsync(keyName(provider));
  if (provider !== 'instance') forgetUsage(provider);
}

/** The provider's key was removed: when it was the one in use, switch to another that still has a key. */
export async function leaveStatusProvider(removed: StatusProviderId): Promise<void> {
  if (current() !== removed) return;
  for (const provider of STATUS_PROVIDERS) {
    if (provider !== removed && (await getStatusKey(provider).catch(() => null))) {
      useSettings.getState().setStatusProvider(provider);
      return;
    }
  }
}

export class NoKeyError extends Error {
  override name = 'NoKeyError';
}

/** GET with a timeout that also covers reading the body; an error body is kept when it is JSON. */
const request = (url: string, init: { headers: Record<string, string> }) =>
  // A redirect would carry the key to another host.
  requestWithTimeout(url, { headers: init.headers, redirect: 'error' }, TIMEOUT_MS, async (res) => {
    const body: unknown = res.status === 204 ? null : res.ok ? await res.json() : await res.json().catch(() => null);
    return { status: res.status, headers: res.headers, json: async () => body };
  });

const UNBILLED = new Set([401, 403, 429]);

/** The free AeroDataBox plan answers one request a second, whoever asks: the others wait for their turn. */
const AERODATABOX_GAP_MS = 1_100;
let nextAeroDataBoxAt = 0;
async function aeroDataBoxTurn(): Promise<void> {
  const now = Date.now();
  const at = Math.max(now, nextAeroDataBoxAt);
  nextAeroDataBoxAt = at + AERODATABOX_GAP_MS;
  if (at > now) await new Promise<void>((resolve) => setTimeout(resolve, at - now));
}

/** Requests with the user's key, counted against the month's limit: past it, none leaves. */
const meteredGet = (provider: StatusProviderId): StatusFetch =>
  provider === 'instance'
    ? async (url, init) => {
        const res = await request(url, init);
        readInstanceUsage(res.headers);
        return res;
      }
    : async (url, init) => {
        if (provider === 'aerodatabox') await aeroDataBoxTurn();
        const cost = spend(provider, url);
        let res: Awaited<ReturnType<typeof request>>;
        try {
          res = await request(url, init);
        } catch (error) {
          // No connection at all; after a timeout the provider may well have answered, and billed.
          if (error instanceof NetworkRequestError && error.kind === 'unavailable') refund(provider, cost);
          throw error;
        }
        if (UNBILLED.has(res.status)) refund(provider, cost);
        correctUsage(provider, cost, res.headers, await res.json());
        return res;
      };

/** Providers that refused their key or ran out of quota are left alone for a while. */
const restingUntil = new Map<StatusProviderId, number>();
const REST_MS = { quota: 15 * 60_000, auth: 60 * 60_000 };

/** Forget provider pauses after the local flight list or a key is cleared. */
export function clearFlightStatusMemoryCache(): void {
  restingUntil.clear();
}

/** Every provider that can answer: a key, and the address too for an instance. */
export async function providersWithKey(): Promise<StatusProviderId[]> {
  const found = await Promise.all(
    STATUS_PROVIDERS.map(async (provider) => {
      const usable = provider === 'instance' ? await getPlanarInstanceCredentials() : await getStatusKey(provider);
      return usable ? [provider] : [];
    }),
  );
  return found.flat();
}

/** Who is asked: the chosen provider, or nobody without its key. */
export async function statusSource(): Promise<StatusProviderId | null> {
  return providersFor(current(), await providersWithKey())[0] ?? null;
}

/** Not to be asked for now: it refused its key, has no quota left, or the user's monthly limit is reached. */
export const isResting = (provider: StatusProviderId): boolean => Date.now() < (restingUntil.get(provider) ?? 0) || isOverBudget(provider);

/** Whether the stored status of a flight is old enough to spend a request on it; asking on demand is always allowed. */
export async function isRefreshDue(flight: FlightRow, report: FlightStatusReport | null): Promise<boolean> {
  if (!flight.carrier || !flight.number) return false;
  const now = new Date();
  const source = await statusSource();
  if (!source || isResting(source)) return false;
  const interval = refreshInterval(source, flight, report, now);
  const last = Math.max(report?.fetchedAt ?? 0, await lastStatusAttempt(flight.id));
  // A flight nobody knows is not asked about every few minutes.
  return now.getTime() - last >= (report ? interval : Math.max(interval, LAUNCH_INTERVAL_MS));
}

/** Fetch and store the status of a flight; null when no provider knows it that day. */
export async function refreshFlightStatus(flight: FlightRow, options: { automatic?: boolean } = {}): Promise<FlightStatusReport | null> {
  const report = await fetchStatusOf(flight, options);
  return report && storeReport(flight, report);
}

/** Refreshes a watched flight through its configured instance after a push notification. */
export async function refreshInstanceFlightStatus(flight: FlightRow): Promise<FlightStatusReport | null> {
  // The instance only told that something changed: the source stays the chosen one.
  if (current() !== 'instance') return refreshFlightStatus(flight, { automatic: true });
  const answer = await askProvider(flight, 'instance');
  const report = answer && (await lookForLanding(flight, answer));
  return report && storeReport(flight, report);
}

/** Stores an answer with what was already known of the flight, and returns it so. */
export async function storeReport(flight: FlightRow, answer: FlightStatusReport): Promise<FlightStatusReport> {
  const { compareWithStored, tellChanges } = await import('@/flights/change-alerts');
  const { stored, changes, moved } = await compareWithStored(flight, answer);
  const report = stored;
  await saveFlightStatus(flight.id, stored);
  await saveFlightPlaces(flight.id, flightPlacesOf(report));
  await tellChanges(flight, report, changes).catch(() => undefined);
  const { followCancellation } = await import('@/flights/cancellation');
  await followCancellation(flight.id, report);
  flightsChanged();
  if (moved) void import('@/notifications/reminders').then(({ syncReminders }) => syncReminders()).catch(() => undefined);
  void syncNextFlightWidget();
  void import('@/widgets/departure-activity').then(({ syncDepartureActivity }) => syncDepartureActivity()).catch(() => undefined);
  return stored;
}

/** Status of any flight, a friend's included, without storing it. */
export async function fetchStatusOf(flight: FlightRow, { automatic = false }: { automatic?: boolean } = {}): Promise<FlightStatusReport | null> {
  if (!flight.carrier || !flight.number) throw new ProviderError('format', 'flight without a flight number');
  const source = await statusSource();
  if (!source) throw new NoKeyError(`no ${current()} key`);
  if (automatic && isResting(source)) return null;
  await noteStatusAttempt(flight.id);
  const report = await askProvider(flight, source);
  return report && lookForLanding(flight, report);
}

/**
 * Runs one request with a provider's key, and leaves the provider alone if it refuses it. An instance without
 * requests left for a `secondary` question still serves the statuses it knows: it is not left alone for that.
 */
export async function withProvider<T>(
  provider: StatusProviderId,
  run: (access: { key: string; gateway: AeroDataBoxGateway; instanceUrl?: string; get: StatusFetch }) => Promise<T>,
  { secondary = false } = {},
): Promise<T> {
  const [key, instance] = await Promise.all([getStatusKey(provider), provider === 'instance' ? getPlanarInstanceCredentials() : Promise.resolve(null)]);
  if (!key || (provider === 'instance' && !instance)) throw new NoKeyError(`no ${provider} key`);
  try {
    const answer = await run({ key, gateway: useSettings.getState().statusGateway, instanceUrl: instance?.url, get: meteredGet(provider) });
    restingUntil.delete(provider);
    return answer;
  } catch (error) {
    // Our own limit is checked on every request: raising it takes effect at once.
    const spared = error instanceof BudgetError || (secondary && provider === 'instance' && error instanceof ProviderError && error.kind === 'quota');
    if (!spared && error instanceof ProviderError && (error.kind === 'quota' || error.kind === 'auth')) restingUntil.set(provider, Date.now() + REST_MS[error.kind]);
    throw error;
  }
}

const askProvider = (flight: FlightRow, provider: StatusProviderId): Promise<FlightStatusReport | null> =>
  withProvider(provider, ({ get: fetcher, ...access }) => fetchFlightStatus(provider, { ...access, ...statusQueryOf(flight) }, fetcher));

/** How a flight is named to a provider. */
export const statusQueryOf = (flight: FlightRow) => ({
  flightNumber: `${flight.carrier ?? ''}${flight.number ?? ''}`,
  date: flight.departure_date,
  from: flight.dep_code,
  to: flight.arr_code,
});

/** Asks the connected instance for its limits. It answers without calling a provider, so a pause after a refusal stays. */
export async function refreshInstanceUsage(): Promise<void> {
  const instance = await getPlanarInstanceCredentials().catch(() => null);
  if (!instance) return;
  const answer = await request(`${instance.url}/v1/usage`, { headers: { Accept: 'application/json', Authorization: `Bearer ${instance.token}` } }).catch(() => null);
  if (answer) readInstanceUsage(answer.headers);
}

/** Bring FlightAware's own total of the month in; what this phone counted is kept if that fails. */
export async function refreshAccountUsage(force = false): Promise<void> {
  const key = await getStatusKey('flightaware').catch(() => null);
  if (!key) return;
  // Free, so also allowed once the limit is reached.
  await syncFlightAwareUsage(async (path) => {
    const res = await request(`${FLIGHTAWARE_BASE}${path}`, { headers: { Accept: 'application/json', 'x-apikey': key.trim() } });
    return res.status === 200 ? res.json() : null;
  }, force).catch(() => undefined);
}

/** Check a key against a well-known flight number on today's date (any answer but auth is fine). */
export async function testStatusKey(key: string, provider: Exclude<StatusProviderId, 'instance'>, gateway: AeroDataBoxGateway): Promise<'ok' | 'auth' | 'quota' | 'error'> {
  try {
    await fetchFlightStatus(provider, { gateway, key, flightNumber: 'AF6', date: localDateString(new Date()) }, meteredGet(provider));
    return 'ok';
  } catch (e) {
    if (e instanceof ProviderError && (e.kind === 'auth' || e.kind === 'quota')) return e.kind;
    return 'error';
  }
}
