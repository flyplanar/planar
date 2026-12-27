/** Where the user and a friend cross paths: on the same plane, or in the same airport at the same time. */
import type { FlightStatusReport } from './aerodatabox.ts';
import { arrivalInstant, departureInstantOf, type FlightLeg } from './flight-end.ts';

export interface EncounterLeg extends FlightLeg {
  id: string;
  /** Airline whatever alphabet or subsidiary its code comes from, and number: what makes it the same flight. */
  airline: string | null;
  number: string | null;
}

export interface Encounter {
  kind: 'flight' | 'airport';
  friendFlightId: string;
  /** Airport where they cross; the departure one for a shared flight. */
  airport: string;
  /** False when times are missing: they are only known to be there on the same day. */
  timed: boolean;
}

const MINUTE = 60_000;
/** Someone who leaves is at the airport this long before, someone who lands this long after. */
const BEFORE_DEPARTURE_MS = 150 * MINUTE;
const AFTER_ARRIVAL_MS = 60 * MINUTE;

type Report = FlightStatusReport | null | undefined;
interface Stay {
  airport: string;
  from: number | null;
  to: number | null;
}

function staysOf(leg: EncounterLeg, report: Report): Stay[] {
  const departure = departureInstantOf(leg, report);
  const arrival = arrivalInstant(leg, report);
  return [
    { airport: leg.dep_ident, from: departure === null ? null : departure - BEFORE_DEPARTURE_MS, to: departure },
    { airport: leg.arr_ident, from: arrival, to: arrival === null ? null : arrival + AFTER_ARRIVAL_MS },
  ];
}

const isSameFlight = (a: EncounterLeg, b: EncounterLeg) =>
  a.departure_date === b.departure_date && a.dep_ident === b.dep_ident && a.arr_ident === b.arr_ident &&
  a.number !== null && a.number === b.number && a.airline !== null && a.airline === b.airline;

/** The best way these two flights bring their passengers together, or null. */
export function encounterBetween(mine: EncounterLeg, myReport: Report, theirs: EncounterLeg, theirReport: Report): Encounter | null {
  const base = { friendFlightId: theirs.id };
  if (isSameFlight(mine, theirs)) return { ...base, kind: 'flight', airport: mine.dep_ident, timed: true };
  let sameDay: Encounter | null = null;
  for (const a of staysOf(mine, myReport)) {
    for (const b of staysOf(theirs, theirReport)) {
      if (a.airport !== b.airport) continue;
      if (a.from !== null && a.to !== null && b.from !== null && b.to !== null) {
        if (a.from <= b.to && b.from <= a.to) return { ...base, kind: 'airport', airport: a.airport, timed: true };
      } else if (mine.departure_date === theirs.departure_date) {
        sameDay ??= { ...base, kind: 'airport', airport: a.airport, timed: false };
      }
    }
  }
  return sameDay;
}
