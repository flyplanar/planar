import type { FlightStatusReport } from '@planar/shared';
import { localDateString } from '@planar/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useFriendsActivity } from './activity';
import { friendFlightStatuses, listFriendFlights, listFriends, pendingClosings, type Friend, type FriendFlight } from './store';

/**
 * Runs `load` when the screen shows and each time something about friends changes. The version must
 * really be used: the React compiler drops a bare `void version`, and the screen then stops updating.
 */
function useFriendsData<T>(load: () => Promise<T>): T | null {
  const version = useFriendsActivity((s) => s.version);
  const [data, setData] = useState<{ version: number; value: T } | null>(null);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      load()
        .then((value) => active && setData({ version, value }))
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, [load, version]),
  );
  return data?.value ?? null;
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

/** Every flight one friend shares. */
export function useFriendFlights(friendId: string): FriendsFlights | null {
  const load = useCallback(async () => {
    const [friends, flights, statuses] = await Promise.all([listFriends(), listFriendFlights({ friendId }), friendFlightStatuses()]);
    return { friends: friends.filter((f) => f.id === friendId), flights, statuses };
  }, [friendId]);
  return useFriendsData(load);
}
