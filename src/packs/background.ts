/**
 * Background upkeep: status of today's flights, then backup, friends and offline map downloads (expo-background-task: BGTaskScheduler on iOS,
 * WorkManager on Android). The system decides when it runs (often at night, on Wi-Fi and
 * charging on iOS); each run prepares the soonest upcoming flights that are not ready.
 * Must be imported from the entry file so the task exists on a headless launch.
 */
import { localDateString } from '@planar/shared';
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { listFlights } from '@/db/flights';
import { hasFriendWork } from '@/friends/store';
import { syncReminders } from '@/notifications/reminders';
import { isBriefRun, scheduleNextRefresh } from '@/flights/background';
import { refreshOwnFlights } from '@/flights/refresh';
import { providersWithKey } from '@/providers/flight-status';
import { getPlanarInstanceCredentials } from '@/providers/instance';
import { useSettings } from '@/settings/store';
import { syncDepartureActivity } from '@/widgets/departure-activity';
import { syncNextFlightWidget } from '@/widgets/sync';
import { flightPackStatus } from './manager';
import { mayAutoDownload, runAirportPlans, runPrepare } from './run';

export const PREPARE_TASK = 'planar-prepare-packs';
/** Only flights departing within this many days are prepared in the background. */
const HORIZON_DAYS = 14;
const MAX_PER_RUN = 2;

TaskManager.defineTask(PREPARE_TASK, async () => {
  try {
    const brief = isBriefRun();
    // The request that started this run is used up: ask for the next one before anything can cut it short.
    await scheduleNextRefresh().catch(() => undefined);
    // Then, as the system may cut the run short: today's flights, with their widget and Live Activity.
    await refreshOwnFlights(1);
    await Promise.all([syncNextFlightWidget(), syncDepartureActivity()]);
    await scheduleNextRefresh().catch(() => undefined);
    if (brief) return BackgroundTask.BackgroundTaskResult.Success;
    const { autoPrepare, widgetBackgroundUpdates, autoInstanceBackup } = useSettings.getState();
    if (autoInstanceBackup) {
      const { runBackupSync } = await import('@/backup/sync');
      // Offline, or the instance wants a new sign-in: the next run tries again, and what follows does not depend on it.
      await runBackupSync({ automatic: true });
    }
    const { syncFriends } = await import('@/friends/sync');
    await syncFriends();
    if (useSettings.getState().notifyFriends || useSettings.getState().friendActivity) {
      const [{ refreshFriendStatuses }, { syncFriendAlerts }, { syncFriendActivity }] = await Promise.all([import('@/friends/status'), import('@/notifications/friend-alerts'), import('@/widgets/friend-activity')]);
      await refreshFriendStatuses();
      await syncFriendAlerts();
      await syncFriendActivity();
    }
    const { tellEncounters } = await import('@/notifications/encounter-alerts');
    await tellEncounters();
    if (!autoPrepare || !(await mayAutoDownload())) {
      if (widgetBackgroundUpdates) await syncNextFlightWidget();
      return BackgroundTask.BackgroundTaskResult.Success;
    }
    const today = new Date();
    const horizon = localDateString(new Date(today.getTime() + HORIZON_DAYS * 86_400_000));
    const { upcoming } = await listFlights(localDateString(today));
    let done = 0;
    let failed = false;
    for (const f of upcoming) {
      if (f.departure_date > horizon || done >= MAX_PER_RUN) break;
      if ((await flightPackStatus(f.id)).ready) continue;
      done++;
      // One flight failing must not keep the next ones from being prepared.
      // The plans continue after runPrepare: wait, or the OS would suspend them.
      await runPrepare(f).then(() => runAirportPlans(f)).catch(() => {
        failed = true;
      });
    }
    // Reminder texts depend on readiness; finish updating them before the OS ends the task.
    if (done) await syncReminders();
    else if (widgetBackgroundUpdates) await syncNextFlightWidget();
    return failed ? BackgroundTask.BackgroundTaskResult.Failed : BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/** Register or unregister the shared background worker according to its enabled features. */
export async function syncBackgroundTasks(
  autoPrepare: boolean,
  widgetBackgroundUpdates: boolean,
  autoInstanceBackup = useSettings.getState().autoInstanceBackup,
): Promise<void> {
  try {
    if ((await BackgroundTask.getStatusAsync()) !== BackgroundTask.BackgroundTaskStatus.Available) return;
    const registered = await TaskManager.isTaskRegisteredAsync(PREPARE_TASK);
    // On by default, but there is nothing to back up to until an instance is connected.
    const backsUp = autoInstanceBackup && (await getPlanarInstanceCredentials().catch(() => null)) !== null;
    const enabled = autoPrepare || widgetBackgroundUpdates || backsUp || (await hasFriendWork().catch(() => false)) || (await providersWithKey().catch(() => [])).length > 0;
    if (enabled && !registered) await BackgroundTask.registerTaskAsync(PREPARE_TASK, { minimumInterval: 60 });
    if (!enabled && registered) await BackgroundTask.unregisterTaskAsync(PREPARE_TASK);
  } catch (e) {
    if (__DEV__) console.warn('syncBackgroundTasks failed', e);
  }
}
