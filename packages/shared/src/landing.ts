/**
 * The landing of a flight its provider never closed, read in what its aircraft broadcast that day.
 * Only for providers whose terms allow another live source (see `allowsOtherLiveSources`).
 */
import type { FlightStatusReport } from './aerodatabox.ts';
import type { AircraftPosition } from './aircraft-trace.ts';
import { distanceM, type LatLon } from './geo.ts';
import { allowsOtherLiveSources } from './status-provider.ts';

export const hasLanded = ({ status }: Pick<FlightStatusReport, 'status'>): boolean => status === 'landed' || status === 'arrived';

const MINUTE = 60_000;
/** It can leave a little before the time its provider gives. */
const EARLY_MS = 20 * MINUTE;
const LONGEST_MS = 24 * 60 * MINUTE;
const AT_AIRPORT_M = 10_000;
/** Where receivers are scarce, the last approach heard: this close, this low, then silence. */
const APPROACH_M = 20_000;
const APPROACH_FT = 6_000;
const SILENCE_MS = 10 * MINUTE;
const APPROACH_MPS = 70;

/**
 * When the aircraft touched down at `arrival`, or null: it must first have been near `departure`
 * since the flight was due to leave, or its landing belongs to another flight.
 */
export function touchdownIn(
  positions: readonly AircraftPosition[],
  { departure, arrival, departureAt }: { departure: LatLon; arrival: LatLon; departureAt: number },
  now: number,
): number | null {
  const nearDeparture = Math.min(150_000, distanceM(departure, arrival) / 3);
  const mine = positions.filter((p) => p.t >= departureAt - EARLY_MS && p.t <= Math.min(now, departureAt + LONGEST_MS)).sort((a, b) => a.t - b.t);
  let left = false;
  for (const [i, p] of mine.entries()) {
    if (!left) {
      left = distanceM(p, departure) < nearDeparture;
      continue;
    }
    const toGo = distanceM(p, arrival);
    if (p.altitudeFt === 0 && toGo < AT_AIRPORT_M) return p.t;
    const silent = (mine[i + 1]?.t ?? now) - p.t > SILENCE_MS;
    if (silent && toGo < APPROACH_M && p.altitudeFt !== null && p.altitudeFt < APPROACH_FT) return p.t + Math.round(toGo / APPROACH_MPS) * 1000;
  }
  return null;
}

const ms = (iso: string | null): number | null => (iso ? Date.parse(iso) : null);

/** Wall clock of an instant at an airport, from another time known there both ways. */
function clockLike(at: number, utc: string | null, local: string | null): string | null {
  const known = ms(utc);
  const [hours, minutes] = (local ?? '').split(':').map(Number);
  if (known === null || hours === undefined || minutes === undefined || Number.isNaN(hours + minutes)) return null;
  const day = 24 * 60;
  const moved = hours * 60 + minutes + Math.floor(at / MINUTE) - Math.floor(known / MINUTE);
  const clock = ((moved % day) + day) % day;
  return `${String(Math.floor(clock / 60)).padStart(2, '0')}:${String(clock % 60).padStart(2, '0')}`;
}

/** The report of a flight seen landing at `at`, whatever its provider still says. */
export function withSeenLanding(report: FlightStatusReport, at: number, seenBy: string): FlightStatusReport {
  const { arrival } = report;
  const { scheduled, estimated } = arrival.gateTime;
  const touchdown = new Date(at).toISOString();
  const planned = ms(scheduled);
  return {
    ...report,
    status: 'landed',
    arrival: {
      ...arrival,
      // What it still announced for the gate is out of date.
      gateTime: { scheduled, estimated: touchdown, actual: null },
      runwayTime: { ...arrival.runwayTime, actual: touchdown },
      estimatedLocal: clockLike(at, scheduled, arrival.scheduledLocal) ?? clockLike(at, estimated, arrival.estimatedLocal),
    },
    arrivalDelayMinutes: planned === null ? null : Math.round((at - planned) / MINUTE),
    landingSeenBy: seenBy,
  };
}

/** A landing already seen stays known when the provider repeats that the flight is on its way; never beside FlightAware data. */
export function withKnownLanding<R extends FlightStatusReport>(before: FlightStatusReport | null | undefined, next: R): R {
  const at = before?.landingSeenBy ? ms(before.arrival.runwayTime.actual) : null;
  if (at === null || !allowsOtherLiveSources(next) || hasLanded(next) || next.status === 'cancelled' || next.status === 'diverted') return next;
  return { ...next, ...withSeenLanding(next, at, before!.landingSeenBy!) };
}
