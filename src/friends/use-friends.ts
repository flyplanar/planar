import type { FlightStatusReport } from '@planar/shared';
import { localDateString } from '@planar/shared';
import { router, useFocusEffect, usePathname } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useFriendsActivity } from './activity';
import { friendFlightStatuses, listFriendFlights, listFriends, pendingClosings, type Friend, type FriendFlight } from './store';

/**
 * Runs `load` when the screen shows and each time something about friends changes. The version must
 * really be used: the React compiler drops a bare `void version`, and the screen then stops updating.
 */
function useFriendsData<T>(load: () => Promise<T>): T | null {
  const version = useFriendsActivity((s) => s.version);
  const [data, setData] = useState<{ version: number; value: T } | null>(null);
  const read = useCallback(() => {
    let active = true;
    load()
      .then((value) => active && setData({ version, value }))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [load, version]);
  // Also under the sheet of a flight opened by a link: the map there needs it before the screen was ever on top.
  useEffect(read, [read]);
  useFocusEffect(read);
  return data?.value ?? null;
}

export const openFriendFlight = (id: string) => router.push({ pathname: '/friends/flight/[id]', params: { id } });

/** The flight whose sheet is open over a map of friends' flights. */
export function useOpenFriendFlight(flights: readonly FriendFlight[]): { open: boolean; focused: FriendFlight | null } {
  const path = /^\/friends\/flight\/([^/]+)$/.exec(usePathname())?.[1];
  if (!path) return { open: false, focused: null };
  const id = decodeURIComponent(path);
  return { open: true, focused: flights.find((f) => f.id === id) ?? null };
}

const loadFriends = async () => {
  const [friends, closings] = await Promise.all([listFriends(), pendingClosings()]);
  return { friends, closings: closings.length };
};
export const useFriends = (): { friends: Friend[]; closings: number } | null => useFriendsData(loadFriends);

export interface FriendsFlights {
  friends: Friend[];
  flights: FriendFlight[];
  statuses: Record<string, FlightStatusReport>;
}

const loadUpcoming = async (): Promise<FriendsFlights> => {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const [friends, flights, statuses] = await Promise.all([listFriends(), listFriendFlights({ from: localDateString(yesterday) }), friendFlightStatuses()]);
  return { friends, flights, statuses };
};
/** Flights of all friends from yesterday on. */
export const useUpcomingFriendFlights = (): FriendsFlights | null => useFriendsData(loadUpcoming);

/** One flight of a friend, by its own id. `friend` or `flight` is null once it is no longer shared. */
export function useFriendFlight(id: string): { friend: Friend | null; flight: FriendFlight | null } | null {
  const load = useCallback(async () => {
    const friendId = id.split(':')[0]!;
    const [friends, flights] = await Promise.all([listFriends(), listFriendFlights({ friendId })]);
    return { friend: friends.find((f) => f.id === friendId) ?? null, flight: flights.find((f) => f.id === id) ?? null };
  }, [id]);
  return useFriendsData(load);
}

/** Every flight one friend shares. */
export function useFriendFlights(friendId: string): FriendsFlights | null {
  const load = useCallback(async () => {
    const [friends, flights, statuses] = await Promise.all([listFriends(), listFriendFlights({ friendId }), friendFlightStatuses()]);
    return { friends: friends.filter((f) => f.id === friendId), flights, statuses };
  }, [friendId]);
  return useFriendsData(load);
}
