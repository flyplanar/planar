import '@/i18n';

import * as Notifications from 'expo-notifications';
import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useCrashNotice } from '@/crash/use-crash-notice';
import { purgeOldFlightStatuses } from '@/db/flight-status';
import { findFlightByNumberDate } from '@/db/flights';
import { syncReminders } from '@/notifications/reminders';
import { syncBackgroundTasks } from '@/packs/background';
import { useSettings } from '@/settings/store';
import { restoreTracking } from '@/tracking/controller';
import { refreshInstanceFlightStatus } from '@/providers/flight-status';
import { useTheme } from '@/theme/use-theme';
import { watchFlightActivity } from '@/widgets/live-activity';
import { syncNextFlightWidget } from '@/widgets/sync';

export { ErrorScreen as ErrorBoundary } from '@/components/error-screen';

export default function RootLayout() {
  const { scheme, colors } = useTheme();
  const onboardingDone = useSettings((s) => s.onboardingDone);
  useReminderLinks();
  useCrashNotice();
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
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider
        value={{
          ...base,
          colors: { ...base.colors, background: colors.background, primary: colors.accent, card: colors.surface },
        }}
      >
        <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
          <Stack.Protected guard={!onboardingDone}>
            <Stack.Screen name="onboarding" options={{ statusBarStyle: 'light' }} />
          </Stack.Protected>
          <Stack.Protected guard={onboardingDone}>
            <Stack.Screen name="(tabs)" />
          </Stack.Protected>
        </Stack>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

/** Open the flight when a reminder is tapped (also on cold start). */
function useReminderLinks() {
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    const url = last?.notification.request.content.data?.url;
    if (url === '/inflight') {
      router.push('/inflight');
      Notifications.clearLastNotificationResponse();
      return;
    }
    if (typeof url === 'string' && url.startsWith('/flight/')) {
      router.push({ pathname: '/flight/[id]', params: { id: url.slice('/flight/'.length) } });
      // Otherwise the same tap navigates again whenever the root layout mounts again.
      Notifications.clearLastNotificationResponse();
      return;
    }
    const data = last?.notification.request.content.data;
    if (typeof data?.number !== 'string' || typeof data?.date !== 'string') return;
    void findFlightByNumberDate(data.number, data.date)
      .then((flight) => {
        if (!flight) return;
        router.push({ pathname: '/flight/[id]', params: { id: flight.id } });
        void refreshInstanceFlightStatus(flight).catch(() => undefined).finally(() => syncNextFlightWidget());
      })
      .catch(() => undefined)
      .finally(() => Notifications.clearLastNotificationResponse());
  }, [last]);
}
