import '@/i18n';

import * as Notifications from 'expo-notifications';
import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSharedPass } from '@/boarding/shared';
import { Onboarding } from '@/components/onboarding/onboarding';
import { useCrashNotice } from '@/crash/use-crash-notice';
import { purgeOldFlightStatuses } from '@/db/flight-status';
import { purgeStatusAttempts } from '@/db/refresh-state';
import { findFlightByNumberDate } from '@/db/flights';
import { useFriendsActivity } from '@/friends/activity';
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
  useInvitationLinks(onboardingDone);
  useSharedPass(onboardingDone);
  useCrashNotice();
  useEffect(() => {
    const restored = restoreTracking();
    void syncReminders();
    void purgeOldFlightStatuses().catch(() => {});
    void purgeStatusAttempts().catch(() => {});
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
        {/* Not a route: the tabs then start as on any launch, with their first screen focused. */}
        {onboardingDone ? <Stack screenOptions={{ headerShown: false }} /> : <Onboarding />}
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

/** Show the invitation the app was opened with, once there are screens to show it over. */
function useInvitationLinks(ready: boolean) {
  const invitation = useFriendsActivity((s) => s.invitation);
  const pathname = usePathname();
  const showing = pathname === '/friends/follow';
  useEffect(() => {
    if (!ready || !invitation || showing) return;
    // Left to the end of the current navigation: on a cold start the tabs are only being mounted.
    const timer = setTimeout(() => router.push('/friends/follow', { withAnchor: true }), 300);
    return () => clearTimeout(timer);
  }, [invitation, ready, showing]);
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
      router.push({ pathname: '/flight/[id]', params: { id: url.slice('/flight/'.length) } }, { withAnchor: true });
      // Otherwise the same tap navigates again whenever the root layout mounts again.
      Notifications.clearLastNotificationResponse();
      return;
    }
    if (typeof url === 'string' && url.startsWith('/friends/flight/')) {
      router.push({ pathname: '/friends/flight/[id]', params: { id: url.slice('/friends/flight/'.length) } }, { withAnchor: true });
      Notifications.clearLastNotificationResponse();
      return;
    }
    const data = last?.notification.request.content.data;
    if (typeof data?.number !== 'string' || typeof data?.date !== 'string') return;
    void findFlightByNumberDate(data.number, data.date)
      .then((flight) => {
        if (!flight) return;
        router.push({ pathname: '/flight/[id]', params: { id: flight.id } }, { withAnchor: true });
        void refreshInstanceFlightStatus(flight).catch(() => undefined).finally(() => syncNextFlightWidget());
      })
      .catch(() => undefined)
      .finally(() => Notifications.clearLastNotificationResponse());
  }, [last]);
}
