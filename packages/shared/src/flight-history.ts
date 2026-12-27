/** What the logbook keeps of a finished flight: its real times, taken from the last status of its provider. */
import type { FlightStatusReport } from './aerodatabox.ts';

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

/** Gate times, or runway ones without them; null while the flight has not arrived for good. */
export function flightRecordOf(report: FlightStatusReport): FlightRecord | null {
  if (report.status !== 'arrived' && report.status !== 'landed' && report.status !== 'diverted') return null;
  const { departure, arrival } = report;
  const record = {
    dep_scheduled_at: ms(departure.gateTime.scheduled),
    dep_actual_at: ms(departure.gateTime.actual) ?? ms(departure.runwayTime.actual),
    arr_scheduled_at: ms(arrival.gateTime.scheduled),
    arr_actual_at: ms(arrival.gateTime.actual) ?? ms(arrival.runwayTime.actual),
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
