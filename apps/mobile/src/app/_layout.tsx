import '@/i18n';

import * as Notifications from 'expo-notifications';
import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import { useEffect } from 'react';
import { purgeOldFlightStatuses } from '@/db/flight-status';
import { syncReminders } from '@/notifications/reminders';
import { syncBackgroundPrepare } from '@/packs/background';
import { useSettings } from '@/settings/store';
import { restoreTracking } from '@/tracking/controller';
import { useTheme } from '@/theme/use-theme';

export default function RootLayout() {
  const { scheme, colors } = useTheme();
  useReminderLinks();
  useEffect(() => {
    void restoreTracking();
    void syncReminders();
    void purgeOldFlightStatuses().catch(() => {});
    void syncBackgroundPrepare(useSettings.getState().autoPrepare);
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
