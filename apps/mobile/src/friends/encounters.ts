/** Friends the user will cross, worked out on this phone from the flights they already share. */
import { encounterBetween, isFlightOver, localDateString, type Encounter, type EncounterLeg, type FlightStatusReport } from '@planar/shared';
import { getFlightStatus } from '@/db/flight-status';
import { airportCode, carrierIdentity, listFlights, type FlightRow } from '@/db/flights';
import { getAirportByCode } from '@/db/airports';
import { friendFlightStatuses, listFriendFlights, listFriends, type FriendFlight } from './store';

export interface FriendEncounter extends Encounter {
  flight: FlightRow;
  friendId: string;
  friendName: string;
  /** Short code of the airport where they cross. */
  airportCode: string;
}

const legOf = async (flight: FlightRow): Promise<EncounterLeg> => ({
  id: flight.id,
  departure_date: flight.departure_date,
  departure_at: flight.departure_at,
  duration_min: flight.duration_min,
  dep_ident: flight.dep_ident,
  arr_ident: flight.arr_ident,
  airline: await carrierIdentity(flight.carrier),
  number: flight.number?.trim().replace(/^0+(?=\d)/, '').toUpperCase() || null,
});

const cancelled = (report: FlightStatusReport | null | undefined) => report?.status === 'cancelled';

/** Encounters of these flights of the user, soonest flight first. */
export async function encountersOf(flights: readonly FlightRow[]): Promise<FriendEncounter[]> {
  const mine = flights.filter((flight) => flight.cancelled_at === null);
  if (!mine.length) return [];
  const friends = new Map((await listFriends()).map((friend) => [friend.id, friend.name]));
  if (!friends.size) return [];
  const first = mine.reduce((date, flight) => (flight.departure_date < date ? flight.departure_date : date), mine[0]!.departure_date);
  const dayBefore = new Date(`${first}T12:00:00`);
  dayBefore.setDate(dayBefore.getDate() - 1);
  const [theirs, reports] = await Promise.all([listFriendFlights({ from: localDateString(dayBefore) }), friendFlightStatuses()]);
  const legs = await Promise.all(theirs.filter((flight) => !cancelled(reports[flight.id])).map(async (flight): Promise<[FriendFlight, EncounterLeg]> => [flight, await legOf(flight)]));
  const found: FriendEncounter[] = [];
  for (const flight of mine) {
    const [leg, report] = await Promise.all([legOf(flight), getFlightStatus(flight.id)]);
    for (const [friendFlight, friendLeg] of legs) {
      const encounter = encounterBetween(leg, report, friendLeg, reports[friendFlight.id]);
      if (!encounter) continue;
      const airport = await getAirportByCode(encounter.airport);
      found.push({
        ...encounter,
        flight,
        friendId: friendFlight.friendId,
        friendName: friends.get(friendFlight.friendId) ?? '',
        airportCode: airport ? airportCode(airport) : encounter.airport,
      });
    }
  }
  return found;
}

export async function upcomingEncounters(): Promise<FriendEncounter[]> {
  const now = new Date();
  const { upcoming } = await listFlights(localDateString(now));
  const ahead: FlightRow[] = [];
  for (const flight of upcoming) if (!isFlightOver(flight, await getFlightStatus(flight.id), now)) ahead.push(flight);
  return encountersOf(ahead);
}
