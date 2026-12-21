import '@/i18n';

import * as Notifications from 'expo-notifications';
import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { purgeOldFlightStatuses } from '@/db/flight-status';
import { syncReminders } from '@/notifications/reminders';
import { syncBackgroundTasks } from '@/packs/background';
import { useSettings } from '@/settings/store';
import { restoreTracking } from '@/tracking/controller';
import { useTheme } from '@/theme/use-theme';
import { watchFlightActivity } from '@/widgets/live-activity';
import { syncNextFlightWidget } from '@/widgets/sync';

export default function RootLayout() {
  const { scheme, colors } = useTheme();
  useReminderLinks();
  useEffect(() => {
    const restored = restoreTracking();
    void syncReminders();
    void purgeOldFlightStatuses().catch(() => {});
    const settings = useSettings.getState();
    void syncBackgroundTasks(settings.autoPrepare, settings.widgetBackgroundUpdates);
    const stopActivity = watchFlightActivity(restored);
    // Back in the foreground: the day or the time zone may have changed since the last sync.
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') void syncNextFlightWidget();
    });
    return () => {
      stopActivity();
      appState.remove();
    };
  }, []);

  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  return (
    <ThemeProvider
      value={{
        ...base,
        colors: { ...base.colors, background: colors.background, primary: colors.accent, card: colors.surface },
      }}
    >
      <Stack screenOptions={{ headerShown: false }} />
    </ThemeProvider>
  );
}

/** Open the flight when a reminder is tapped (also on cold start). */
function useReminderLinks() {
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    const url = last?.notification.request.content.data?.url;
    if (typeof url === 'string' && url.startsWith('/flight/')) {
      router.push({ pathname: '/flight/[id]', params: { id: url.slice('/flight/'.length) } });
      // Otherwise the same tap navigates again whenever the root layout mounts again.
      Notifications.clearLastNotificationResponse();
    }
  }, [last]);
}
