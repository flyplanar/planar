/** What a flight sheet, a card and the map all show of a flight at one moment. */
import { routeProgress } from '@planar/flight-engine';
import {
  distanceM,
  flightMoment,
  interpolateGreatCircle,
  initialBearingDeg,
  refineMoment,
  timeProgress,
  type FlightMoment,
  type FlightPlaces,
  type FlightStatusReport,
  type LatLon,
  type LivePosition,
} from '@planar/shared';
import type { FlightRow } from '@/db/flights';

/** A position older than this no longer says where the aircraft is. */
export const LIVE_MAX_AGE_MS = 10 * 60_000;

export interface FlightView {
  moment: FlightMoment;
  /** Where the aircraft is, when its position is recent. */
  position: LivePosition | null;
  /** Share of the route flown, 0 to 1; null when nothing tells it. */
  progress: number | null;
  /** Metres left, only from a position. */
  toGoM: number | null;
}

export const endsOf = (flight: FlightRow): { from: LatLon; to: LatLon } => ({
  from: { lat: flight.dep_lat, lon: flight.dep_lon },
  to: { lat: flight.arr_lat, lon: flight.arr_lon },
});

const inTheAir = (moment: FlightMoment) => moment.kind === 'airborne' || moment.kind === 'departed' || moment.kind === 'assumed';

export function flightView(flight: FlightRow, report: FlightStatusReport | null | undefined, live: LivePosition | null, now: number): FlightView {
  const { from, to } = endsOf(flight);
  const position = live && now - live.t <= LIVE_MAX_AGE_MS ? live : null;
  let moment = flightMoment(flight, report, now);
  // Statuses are only kept for a few days: after that, what was saved with the flight.
  if (flight.cancelled_at !== null) moment = { kind: 'cancelled', at: null, next: null };
  else if (moment.kind === 'assumedLanded' && flight.arr_actual_at !== null) moment = { kind: 'arrived', at: flight.arr_actual_at, next: null };
  else moment = refineMoment(moment, position, from, to);
  if (position && inTheAir(moment)) {
    const { fraction, toGoM } = routeProgress(from, to, position);
    return { moment, position, progress: Math.max(0.03, Math.min(0.97, fraction)), toGoM };
  }
  const progress = moment.kind === 'taxi' ? 0 : moment.kind === 'landed' || moment.kind === 'arrived' ? 1 : timeProgress(flight, report, now);
  return { moment, position, progress, toGoM: null };
}

/** Heading of an aircraft that does not tell its own. */
export const headingOf = (position: LivePosition, to: LatLon): number => position.trackDeg ?? initialBearingDeg(position, to);

/** Where the timetable puts a flight in the air whose position nobody gives. */
export function estimatedPosition(flight: FlightRow, view: FlightView): (LatLon & { heading: number }) | null {
  if (view.position || view.progress === null || !inTheAir(view.moment)) return null;
  const { from, to } = endsOf(flight);
  const at = interpolateGreatCircle(from, to, view.progress);
  return { ...at, heading: initialBearingDeg(at, to) };
}

export const routeLengthM = (flight: FlightRow): number => {
  const { from, to } = endsOf(flight);
  return distanceM(from, to);
};

/** Terminals, desk, gates and belt: from the status, then as saved with the flight. */
export function placesOf(flight: FlightRow, report: FlightStatusReport | null | undefined): FlightPlaces {
  const { departure: dep, arrival: arr } = report ?? {};
  return {
    depTerminal: dep?.terminal ?? flight.dep_terminal,
    depDesk: dep?.checkInDesk ?? flight.dep_desk,
    depGate: dep?.gate ?? flight.dep_gate,
    arrTerminal: arr?.terminal ?? flight.arr_terminal,
    arrGate: arr?.gate ?? flight.arr_gate,
    arrBelt: arr?.baggageBelt ?? flight.arr_belt,
  };
}
