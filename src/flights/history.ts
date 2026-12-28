/**
 * Once a flight is over: its real times, its aircraft and the path it flew, asked once and then kept
 * with the flight. Past flights added without them are completed in the same way, as far back as the
 * user's provider goes. The instance receives all of it with the backup of the flights.
 */
import {
  allowsOtherLiveSources,
  daysAhead,
  fetchAdsbTrace,
  fetchFlightAwareHistory,
  fetchFlightAwareTrack,
  fetchFlightStatus,
  fetchPlanarInstanceTrack,
  FLIGHTAWARE_RECENT_DAYS,
  flightRecordOf,
  flightTrace,
  historyProviders,
  isFlightOver,
  localDateString,
  ProviderError,
  traceTrackPoints,
  unclosedRecordOf,
  type AircraftPosition,
  type FlightStatusReport,
  type StatusFetch,
  type StatusProviderId,
} from '@planar/shared';
import { getAppDb } from '@/db/app-db';
import { getFlightStatus } from '@/db/flight-status';
import { flightPlacesOf, saveFlightPlaces, saveFlightRecord, type FlightRow } from '@/db/flights';
import { historyState, setHistoryState } from '@/db/refresh-state';
import { hasTrack, saveFlownTrack } from '@/db/tracks';
import { flownSummary, type FlownSource } from '@/logbook/summaries';
import { requestWithTimeout } from '@/network/request';
import { hasRoom } from '@/providers/usage';
import { isResting, providersWithKey, statusQueryOf, storeReport, withProvider } from '@/providers/flight-status';
import { useSettings } from '@/settings/store';
import { flightsChanged, useFlightsActivity } from './activity';
import { pause } from './refresh';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Flights completed without being asked, per pass, and the time between two passes. */
const AUTOMATIC_FLIGHTS = 8;
const PASS_INTERVAL_MS = 20 * 60_000;
/** A flight nobody knows is asked about again this many times in all. */
const MAX_TRIES = 3;
/** Share of the monthly limit past flights may use up to: on their own, then when the user asks for all of them. */
const AUTOMATIC_SHARE = 0.5;
const ALL_SHARE = 0.8;
/** adsb.lol serves the current day only. */
const TRACE_MAX_AGE_MS = 20 * HOUR;

/** Requests a minute allowed on the smallest plan of each provider, as a pause between two flights. An instance takes 60, and a flight can need two. */
const PAUSES: Record<StatusProviderId, number> = { aerodatabox: 1_200, airlabs: 1_200, instance: 2_500, flightaware: 13_000 };

/** A FlightAware key without the paid history: its refusal says nothing about the key itself. */
let noFlightAwareHistory = false;

const recordName = (report: FlightStatusReport) => report.source ?? report.provider;
const daysAgo = (flight: FlightRow, now: Date) => -daysAhead(flight.departure_date, now);

/** Null when the provider does not know the flight, undefined when its plan cannot tell. */
async function askHistory(provider: StatusProviderId, flight: FlightRow, now: Date): Promise<FlightStatusReport | null | undefined> {
  const old = provider === 'flightaware' && daysAgo(flight, now) > FLIGHTAWARE_RECENT_DAYS;
  if (old && noFlightAwareHistory) return undefined;
  const query = statusQueryOf(flight);
  return withProvider(provider, async ({ get, ...access }) => {
    if (!old) return fetchFlightStatus(provider, { ...access, ...query }, get);
    try {
      return await fetchFlightAwareHistory({ key: access.key, ...query }, get);
    } catch (error) {
      if (!(error instanceof ProviderError) || error.kind !== 'auth') throw error;
      noFlightAwareHistory = true;
      return undefined;
    }
  });
}

const getTrace: StatusFetch = (url, init) =>
  requestWithTimeout(url, init, 30_000, async (response) => {
    const body: unknown = response.ok && response.status !== 204 ? await response.json() : null;
    return { status: response.status, json: async () => body };
  });

/** The path flown, from the provider of the report, or from adsb.lol when that provider allows it. */
async function flownPath(flight: FlightRow, report: FlightStatusReport, now: Date): Promise<{ positions: AircraftPosition[]; source: FlownSource } | null> {
  if (report.provider === 'flightaware') {
    const id = report.refs?.flight;
    const old = daysAgo(flight, now) > FLIGHTAWARE_RECENT_DAYS;
    if (!id) return null;
    return { positions: await withProvider('flightaware', ({ key, get }) => fetchFlightAwareTrack(key, id, old, get)), source: 'flightaware' };
  }
  if (report.provider === 'instance' && report.source === 'flightaware') {
    if (!report.refs?.flight) return null;
    const query = statusQueryOf(flight);
    return { positions: await withProvider('instance', ({ key, instanceUrl, get }) => fetchPlanarInstanceTrack({ key, instanceUrl, ...query }, get), { secondary: true }), source: 'flightaware' };
  }
  const hex = report.aircraft?.icao24;
  const landed = flightRecordOf(report)?.arr_actual_at;
  if (!hex || !landed || !allowsOtherLiveSources(report) || now.getTime() - landed > TRACE_MAX_AGE_MS) return null;
  return { positions: await fetchAdsbTrace(hex, getTrace), source: 'adsb.lol' };
}

async function saveFlownPath(flight: FlightRow, report: FlightStatusReport, now: Date): Promise<void> {
  if (await hasTrack(flight.id)) return;
  const record = flightRecordOf(report);
  const departureAt = record?.dep_actual_at ?? record?.dep_scheduled_at;
  const arrivalAt = record?.arr_actual_at ?? record?.arr_scheduled_at;
  // A diverted flight does not join both airports.
  if (!departureAt || !arrivalAt || report.status === 'diverted') return;
  const path = await flownPath(flight, report, now);
  const mine = path && flightTrace(path.positions, {
    departure: { lat: flight.dep_lat, lon: flight.dep_lon },
    arrival: { lat: flight.arr_lat, lon: flight.arr_lon },
    departureAt,
    arrivalAt,
  });
  if (!path || !mine) return;
  const points = traceTrackPoints(mine);
  await saveFlownTrack(flight.id, points, flownSummary(points, path.source));
}

/** `live`: it is not over after all, and its new status is stored. */
type Outcome = 'done' | 'live' | 'unknown';

/** The last status already has the final times: asking again would only cost a request. */
function finalReport(report: FlightStatusReport | null): FlightStatusReport | null {
  const final = report?.status === 'arrived' && report.departure.gateTime.actual && report.arrival.gateTime.actual;
  return final && flightRecordOf(report) ? report : null;
}

/** `unclosed`: take the last times announced for a flight its provider never closed. */
async function saveOutcome(flight: FlightRow, report: FlightStatusReport, now: Date, unclosed = false): Promise<Outcome | null> {
  if (report.status === 'cancelled') {
    // Only a flight planned here and seen in time: an older one would leave the logbook without a word,
    // and a diary or a path says the user flew it.
    const planned = !flight.source.startsWith('import:') && localDateString(new Date(flight.created_at)) <= flight.departure_date;
    if (planned && daysAgo(flight, now) <= 1 && !(await hasTrack(flight.id))) await storeReport(flight, report);
    return 'done';
  }
  const record = flightRecordOf(report) ?? (unclosed ? unclosedRecordOf(report) : null);
  if (!record) {
    if (report.status === 'unknown' || daysAgo(flight, now) > 1 || isFlightOver(flight, report, now)) return null;
    await storeReport(flight, report);
    return 'live';
  }
  await saveFlightRecord(flight.id, {
    ...record,
    registration: report.aircraft?.registration ?? null,
    aircraft_type: report.aircraft?.modelName ?? null,
    record_source: recordName(report),
  });
  await saveFlightPlaces(flight.id, flightPlacesOf(report));
  // The times are kept even when the path cannot be read.
  await saveFlownPath(flight, report, now).catch(() => undefined);
  return 'done';
}

/** Asks about one flight that is over. Throws when no provider could answer. */
async function complete(flight: FlightRow, sources: readonly StatusProviderId[], now: Date, share = 1): Promise<Outcome> {
  const known = finalReport(await getFlightStatus(flight.id));
  if (known) return (await saveOutcome(flight, known, now)) ?? 'unknown';
  let failure: unknown = null;
  let answered = false;
  let unclosed: FlightStatusReport | null = null;
  for (const provider of sources) {
    if (isResting(provider) || !hasRoom(provider, share)) {
      failure ??= new ProviderError('quota', `${provider} is resting`);
      continue;
    }
    let report: FlightStatusReport | null | undefined;
    try {
      report = await askHistory(provider, flight, now);
    } catch (error) {
      failure ??= error;
      continue;
    }
    answered ||= report !== undefined;
    const outcome = report ? await saveOutcome(flight, report, now) : null;
    if (outcome) return outcome;
    // Another provider may have seen it arrive; a recent flight may still be closed.
    if (report && daysAgo(flight, now) > 1 && unclosedRecordOf(report)) unclosed ??= report;
  }
  if (unclosed) return (await saveOutcome(flight, unclosed, now, true)) ?? 'unknown';
  if (failure && !answered) throw failure;
  return 'unknown';
}

async function settle(flight: FlightRow, outcome: Outcome, now: Date): Promise<void> {
  if (outcome === 'live') return;
  const tries = ((await historyState(flight.id))?.tries ?? 0) + 1;
  // A provider may close a flight late: soon again for a recent one, much later for an old one.
  const wait = daysAgo(flight, now) <= 2 ? 6 * HOUR : 30 * DAY;
  await setHistoryState(flight.id, { tries, next_at: outcome === 'done' || tries >= MAX_TRIES ? null : now.getTime() + wait });
}

/** Flights that are over and still lack their real times, most recent first, with who can tell. */
async function pendingFlights(now: Date): Promise<{ flight: FlightRow; sources: StatusProviderId[] }[]> {
  const keys = await providersWithKey();
  if (!keys.length) return [];
  const db = await getAppDb();
  const rows = await db.getAllAsync<FlightRow>(
    `SELECT f.* FROM flights f LEFT JOIN flight_history_state s ON s.flight_id = f.id
      WHERE f.carrier IS NOT NULL AND f.number IS NOT NULL AND f.cancelled_at IS NULL AND f.departure_date <= ?
        AND f.dep_actual_at IS NULL AND f.arr_actual_at IS NULL AND (s.flight_id IS NULL OR s.next_at <= ?)
      ORDER BY f.departure_date DESC, f.created_at DESC`,
    [localDateString(now), now.getTime()],
  );
  const chosen = useSettings.getState().statusProvider;
  const pending = await Promise.all(
    rows.map(async (flight) => {
      const sources = historyProviders(chosen, keys, daysAgo(flight, now));
      const recent = daysAgo(flight, now) <= 2;
      const over = sources.length > 0 && isFlightOver(flight, recent ? await getFlightStatus(flight.id) : null, now);
      return over ? [{ flight, sources }] : [];
    }),
  );
  return pending.flat();
}

export const countPendingFlights = async (): Promise<number> => (await pendingFlights(new Date())).length;

let running: Promise<void> | null = null;
let runningAll = false;
let lastPass = 0;

/** `all`: the user asked for every past flight, rather than a few at a time. */
export function completePastFlights({ all = false } = {}): Promise<void> {
  // Asked for during an automatic pass: every flight comes right after it.
  if (running) return all && !runningAll ? running.then(() => completePastFlights({ all })) : running;
  if (!all && (!useSettings.getState().completeFlights || Date.now() - lastPass < PASS_INTERVAL_MS)) return Promise.resolve();
  lastPass = Date.now();
  runningAll = all;
  running = pass(all)
    .catch(() => undefined)
    .finally(() => {
      running = null;
      if (useFlightsActivity.getState().completing !== null) useFlightsActivity.setState({ completing: null });
    });
  return running;
}

async function pass(all: boolean): Promise<void> {
  const now = new Date();
  const pending = await pendingFlights(now);
  const wanted = all ? pending : pending.slice(0, AUTOMATIC_FLIGHTS);
  let changed = false;
  let errors = 0;
  try {
    for (const [index, { flight, sources }] of wanted.entries()) {
      if (all) useFlightsActivity.setState({ completing: wanted.length - index });
      if (index) await pause(PAUSES[sources[0]!]);
      try {
        const outcome = await complete(flight, sources, now, all ? ALL_SHARE : AUTOMATIC_SHARE);
        await settle(flight, outcome, now);
        changed ||= outcome === 'done';
        errors = 0;
      } catch (error) {
        // Offline, no quota left or a provider that is down: the others would fail as well. This one is taken again next time.
        if (!(error instanceof ProviderError) || (error.kind !== 'http' && error.kind !== 'format') || ++errors > 1) return;
        // Only this flight is refused: it must not keep the older ones waiting.
        await settle(flight, 'unknown', now);
      }
    }
  } finally {
    if (changed) flightsChanged();
  }
}

/** What a provider says of a past flight, without storing it: a friend's. Throws when none could answer. */
export async function askPastFlight(flight: FlightRow): Promise<FlightStatusReport | null> {
  const now = new Date();
  let failure: unknown = null;
  let answered = false;
  for (const provider of historyProviders(useSettings.getState().statusProvider, await providersWithKey(), Math.max(0, daysAgo(flight, now)))) {
    try {
      const report = await askHistory(provider, flight, now);
      if (report) return report;
      answered ||= report === null;
    } catch (error) {
      failure ??= error;
    }
  }
  if (failure && !answered) throw failure;
  return null;
}

/** Asks about one past flight at the user's request, whatever was answered before. */
export async function completeFlight(flight: FlightRow): Promise<Outcome> {
  const now = new Date();
  const sources = historyProviders(useSettings.getState().statusProvider, await providersWithKey(), Math.max(0, daysAgo(flight, now)));
  const outcome = sources.length ? await complete(flight, sources, now) : 'unknown';
  await settle(flight, outcome, now);
  if (outcome === 'done') flightsChanged();
  return outcome;
}
