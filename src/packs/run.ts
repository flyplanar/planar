/**
 * One entry point to prepare a flight's offline maps, shared by the flight screen, the
 * automatic preparation after adding a flight and the background task. Concurrent calls for the
 * same flight join the running one.
 */
import * as Network from 'expo-network';
import { type FlightRow } from '@/db/flights';
import { t } from '@/i18n';
import { NetworkRequestError } from '@/network/request';
import { syncReminders } from '@/notifications/reminders';
import { useSettings } from '@/settings/store';
import { fetchAirportPlans, FlightDeletedError, prepareFlight, type PackStatus } from './manager';
import { HttpError } from './remote';
import { setPrepare } from './store';

const running = new Map<string, Promise<PackStatus>>();
let resetLocked = false;
let resetQueue: Promise<void> = Promise.resolve();

/** What went wrong, in words the reader can act on: exception texts are English and technical. */
function prepareErrorText(e: unknown): string {
  if (e instanceof HttpError && e.status === 404) return t('settings.dataSourceMissing');
  if (e instanceof HttpError || e instanceof NetworkRequestError) return t('settings.dataSourceError');
  return t('flights.prepareFailed');
}

/** Hold off new pack downloads and wait for existing downloads before deleting their files. */
export async function withPackResetLock<T>(task: () => Promise<T>): Promise<T> {
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const previous = resetQueue;
  resetQueue = previous.then(() => current);
  await previous;
  resetLocked = true;
  try {
    await Promise.all([...running.values(), ...runningPlans.values()].map((job) => job.catch(() => undefined)));
    return await task();
  } finally {
    resetLocked = false;
    release();
  }
}

export function runPrepare(flight: FlightRow): Promise<PackStatus> {
  if (resetLocked) return Promise.reject(new Error('Offline map reset is in progress'));
  const current = running.get(flight.id);
  if (current) return current;
  const job = (async () => {
    setPrepare(flight.id, { phase: 'running', step: null, done: 0, total: 0, error: null });
    try {
      const status = await prepareFlight(flight, (step, done, total) => setPrepare(flight.id, { step, done, total }));
      setPrepare(flight.id, { phase: 'idle', step: null });
      void runAirportPlans(flight).catch(() => undefined);
      void syncReminders();
      return status;
    } catch (e) {
      setPrepare(flight.id, e instanceof FlightDeletedError ? { phase: 'idle', step: null } : { phase: 'error', error: prepareErrorText(e) });
      throw e;
    } finally {
      running.delete(flight.id);
    }
  })();
  running.set(flight.id, job);
  return job;
}

const runningPlans = new Map<string, Promise<void>>();

/** Fetch the airport plans a flight lacks. Started after each preparation; never throws. */
export function runAirportPlans(flight: FlightRow): Promise<void> {
  if (resetLocked) return Promise.resolve();
  const current = runningPlans.get(flight.id);
  if (current) return current;
  setPrepare(flight.id, { airports: true });
  const job = fetchAirportPlans(flight).finally(() => {
    runningPlans.delete(flight.id);
    setPrepare(flight.id, { airports: false });
  });
  runningPlans.set(flight.id, job);
  return job;
}

/** Whether automatic downloads may run now (setting on, connected, unmetered if required). */
export async function mayAutoDownload(): Promise<boolean> {
  const { autoPrepare, wifiOnly } = useSettings.getState();
  if (!autoPrepare) return false;
  const net = await Network.getNetworkStateAsync();
  if (!net.isConnected || net.isInternetReachable === false) return false;
  if (!wifiOnly) return true;
  // Anything but cellular: on iOS a VPN makes even Wi-Fi report UNKNOWN (or OTHER).
  return net.type !== Network.NetworkStateType.CELLULAR && net.type !== Network.NetworkStateType.NONE;
}

/** Prepare a newly added flight in the background of the UI when allowed. Never throws. */
export async function autoPrepare(flight: FlightRow): Promise<void> {
  try {
    if (await mayAutoDownload()) await runPrepare(flight);
  } catch {
    // The state is in the packs store; the background task will retry.
  }
}
