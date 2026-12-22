import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { FLIGHT_SHEET_DETENTS, FLIGHT_SHEET_INITIAL } from '@/components/flight/sheet-detents';
import { useTheme } from '@/theme/use-theme';

export { ErrorScreen as ErrorBoundary } from '@/components/error-screen';

/** A flight opened from a link or a notification still has the map and the list beneath it. */
export const unstable_settings = { anchor: 'index' };

export default function Layout() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: t('flights.title'), headerLargeTitle: true }} />
      <Stack.Screen
        name="add"
        options={{
          title: t('flights.addTitle'),
          presentation: 'modal',
          // The form sits on the grouped background: the header blends into it.
          headerStyle: { backgroundColor: colors.background },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      />
      <Stack.Screen
        name="flight/[id]"
        options={{
          // A native sheet over the map, which stays usable behind it until the sheet is fully open.
          presentation: 'formSheet',
          headerShown: false,
          sheetAllowedDetents: [...FLIGHT_SHEET_DETENTS],
          sheetInitialDetentIndex: FLIGHT_SHEET_INITIAL,
          sheetLargestUndimmedDetentIndex: FLIGHT_SHEET_INITIAL,
          sheetGrabberVisible: true,
          contentStyle: { backgroundColor: colors.background },
        }}
      />
      <Stack.Screen name="friends" options={{ title: t('friends.title'), headerLargeTitle: true }} />
      <Stack.Screen name="friend/[id]" options={{ title: '' }} />
      <Stack.Screen name="friend-settings" options={{ title: t('friends.manage') }} />
      <Stack.Screen
        name="friend-invite"
        options={{ title: t('friends.shareMine'), presentation: 'formSheet', sheetAllowedDetents: [0.75, 1], sheetGrabberVisible: true }}
      />
      <Stack.Screen
        name="friend-follow"
        options={{ title: t('friends.followTitle'), presentation: 'formSheet', sheetAllowedDetents: [0.75, 1], sheetGrabberVisible: true }}
      />
      <Stack.Screen name="scan" options={{ title: t('scan.headerTitle'), presentation: 'modal' }} />
    </Stack>
  );
}
