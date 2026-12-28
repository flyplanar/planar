import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { FLIGHT_SHEET_DETENTS, FLIGHT_SHEET_INITIAL } from '@/components/flight/sheet-detents';
import { useTheme } from '@/theme/use-theme';

export { ErrorScreen as ErrorBoundary } from '@/components/error-screen';

/** An invitation opened from its link still has the friends map beneath it. */
export const unstable_settings = { anchor: 'index' };

export default function Layout() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: t('friends.title'), headerShown: false }} />
      <Stack.Screen name="list" options={{ title: t('friends.settingsTitle') }} />
      <Stack.Screen name="[id]" options={{ title: '' }} />
      <Stack.Screen
        name="flight/[id]"
        options={{
          // As in the Flights tab: a native sheet over the map, which shows the route.
          presentation: 'formSheet',
          headerShown: false,
          sheetAllowedDetents: [...FLIGHT_SHEET_DETENTS],
          sheetInitialDetentIndex: FLIGHT_SHEET_INITIAL,
          sheetLargestUndimmedDetentIndex: FLIGHT_SHEET_INITIAL,
          sheetGrabberVisible: true,
          contentStyle: { backgroundColor: colors.background },
        }}
      />
      <Stack.Screen name="settings" options={{ title: t('friends.manage') }} />
      <Stack.Screen
        name="invite"
        options={{ title: t('friends.shareMine'), presentation: 'formSheet', sheetAllowedDetents: [0.75, 1], sheetGrabberVisible: true }}
      />
      <Stack.Screen
        name="follow"
        options={{ title: t('friends.followTitle'), presentation: 'formSheet', sheetAllowedDetents: [0.75, 1], sheetGrabberVisible: true }}
      />
    </Stack>
  );
}
