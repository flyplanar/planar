/** When to leave for the airport: the departure, less the time to be there early, less the way. */
import type { FlightStatusReport } from './aerodatabox.ts';
import { departureInstantOf, type FlightTiming } from './flight-end.ts';

export const DEFAULT_AIRPORT_MARGIN_MIN = 120;
export const AIRPORT_MARGIN = { min: 30, max: 240, step: 15 } as const;
export const TRAVEL_TIME = { min: 5, max: 360, step: 5 } as const;

export interface LeavePlan {
  /** When to leave (ms). */
  leaveAt: number;
  /** Expected at the airport (ms). */
  arriveAt: number;
  /** Minutes the departure has moved, when that moved the plan. */
  delayMin: number;
}

/** Null without a departure time. Follows the delay a provider announces; an earlier departure as well. */
export function leavePlan(flight: FlightTiming, report: FlightStatusReport | null | undefined, travelMin: number, marginMin: number): LeavePlan | null {
  const departure = departureInstantOf(flight, report);
  if (departure === null) return null;
  const scheduled = report?.departure.gateTime.scheduled ? Date.parse(report.departure.gateTime.scheduled) : flight.departure_at;
  const arriveAt = departure - marginMin * 60_000;
  return {
    arriveAt,
    leaveAt: arriveAt - travelMin * 60_000,
    delayMin: scheduled !== null && Number.isFinite(scheduled) ? Math.round((departure - scheduled) / 60_000) : 0,
  };
}
