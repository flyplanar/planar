import { AppState } from 'react-native';
import { useFriendsActivity } from '@/friends/activity';

/** While the app is open, flights are looked at this often; a request only leaves for those that are due. */
const TICK_MS = 60_000;

async function update(): Promise<void> {
  const { refreshOwnFlights } = await import('./refresh');
  const { refreshAccountUsage } = await import('@/providers/flight-status');
  await refreshAccountUsage();
  await refreshOwnFlights();
  const { syncDepartureActivity } = await import('@/widgets/departure-activity');
  await syncDepartureActivity();
  const [{ refreshFriends }, { refreshFriendStatuses }] = await Promise.all([import('@/friends/sync'), import('@/friends/status')]);
  await refreshFriends().catch(() => undefined);
  await refreshFriendStatuses();
  const { syncFriendActivity } = await import('@/widgets/friend-activity');
  await syncFriendActivity();
  const { tellEncounters } = await import('@/notifications/encounter-alerts');
  await tellEncounters();
  const { completePastFlights } = await import('./history');
  // Not awaited: it may last, and today's flights must still be looked at every minute.
  void completePastFlights();
}

let timer: ReturnType<typeof setTimeout> | null = null;
function next(delayMs: number): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    if (AppState.currentState !== 'active') return;
    void update()
      .catch(() => undefined)
      .finally(() => {
        // Coming back to the foreground meanwhile has already set the next one.
        if (!timer) next(TICK_MS);
      });
  }, delayMs);
}

// Once the first screen is up.
next(2_000);
AppState.addEventListener('change', (state) => {
  if (state === 'active') next(700);
  // Leaving the app: ask the system for a refresh when the next flight will need one.
  else if (state === 'background') void import('./background').then((m) => m.scheduleNextRefresh()).catch(() => undefined);
});

// Friends' flights came, changed or left: their landings and Live Activity follow, once things settle.
let planning: ReturnType<typeof setTimeout> | null = null;
useFriendsActivity.subscribe((state, previous) => {
  if (state.version === previous.version) return;
  if (planning) clearTimeout(planning);
  planning = setTimeout(() => {
    void import('@/notifications/friend-alerts').then((m) => m.syncFriendAlerts()).catch(() => undefined);
    void import('@/widgets/friend-activity').then((m) => m.syncFriendActivity()).catch(() => undefined);
  }, 1_500);
});
