/** What the logbook keeps of a finished flight: its real times, taken from the last status of its provider. */
import type { FlightStatusReport } from './aerodatabox.ts';
import { providersFor } from './refresh-policy.ts';
import type { StatusProviderId } from './status-provider.ts';

export interface FlightRecord {
  dep_scheduled_at: number | null;
  dep_actual_at: number | null;
  arr_scheduled_at: number | null;
  arr_actual_at: number | null;
}

const ms = (iso: string | null | undefined): number | null => {
  const at = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(at) ? at : null;
};

/** Time at the gate, unless it is earlier than the touchdown: a provider can leave the planned time there. */
function arrivedAt({ gateTime, runwayTime }: FlightStatusReport['arrival']): number | null {
  const [gate, runway] = [ms(gateTime.actual), ms(runwayTime.actual)];
  return gate !== null && runway !== null ? Math.max(gate, runway) : (gate ?? runway);
}

/** Gate times, or runway ones without them; null while the flight has not arrived for good. */
export function flightRecordOf(report: FlightStatusReport): FlightRecord | null {
  if (report.status !== 'arrived' && report.status !== 'landed' && report.status !== 'diverted') return null;
  const { departure, arrival } = report;
  const record = {
    dep_scheduled_at: ms(departure.gateTime.scheduled),
    dep_actual_at: ms(departure.gateTime.actual) ?? ms(departure.runwayTime.actual),
    arr_scheduled_at: ms(arrival.gateTime.scheduled),
    arr_actual_at: arrivedAt(arrival),
  };
  return record.arr_actual_at === null && record.dep_actual_at === null ? null : record;
}

/**
 * For a flight long over that its provider left on the way: the last times it gave. An arrival still
 * announced on time says nothing, so the delay then comes from the departure.
 */
export function unclosedRecordOf(report: FlightStatusReport): FlightRecord | null {
  if (report.status !== 'departed' && report.status !== 'airborne') return null;
  const { departure, arrival } = report;
  const scheduled = ms(arrival.gateTime.scheduled);
  const announced = ms(arrival.gateTime.estimated);
  const record = {
    dep_scheduled_at: ms(departure.gateTime.scheduled),
    dep_actual_at: ms(departure.gateTime.actual) ?? ms(departure.runwayTime.actual),
    arr_scheduled_at: scheduled,
    arr_actual_at: arrivedAt(arrival) ?? (announced === scheduled ? null : announced),
  };
  return record.arr_actual_at === null && record.dep_actual_at === null ? null : record;
}

/** Minutes late on arrival, negative when early; the departure stands in when the arrival is unknown. */
export function recordedDelay(record: FlightRecord): number | null {
  const between = (actual: number | null, scheduled: number | null) => (actual !== null && scheduled !== null ? Math.round((actual - scheduled) / 60_000) : null);
  const delay = between(record.arr_actual_at, record.arr_scheduled_at) ?? between(record.dep_actual_at, record.dep_scheduled_at);
  // More than two days off is a mismatched record, not a delay.
  return delay !== null && Math.abs(delay) <= 2 * 24 * 60 ? delay : null;
}

/** How many days back each provider answers about a finished flight, on the plans that go furthest. */
const HISTORY_DAYS: Record<StatusProviderId, number> = { aerodatabox: 364, flightaware: Infinity, airlabs: 1, instance: 364 };
/** Past this, FlightAware only answers its paid tiers. */
export const FLIGHTAWARE_RECENT_DAYS = 9;

/** Providers to ask about a flight that left `daysAgo` days ago, best first. */
export function historyProviders(chosen: StatusProviderId, withKey: readonly StatusProviderId[], daysAgo: number): StatusProviderId[] {
  const reachable = providersFor(chosen, withKey, 0).filter((provider) => daysAgo <= HISTORY_DAYS[provider]);
  return daysAgo > FLIGHTAWARE_RECENT_DAYS ? reachable.sort((a, b) => Number(a === 'flightaware') - Number(b === 'flightaware')) : reachable;
}
