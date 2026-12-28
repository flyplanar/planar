import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/theme/use-theme';

export { ErrorScreen as ErrorBoundary } from '@/components/error-screen';

export default function Layout() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: t('settings.title'), headerLargeTitle: true }} />
      <Stack.Screen name="display" options={{ title: t('settings.display') }} />
      <Stack.Screen name="notifications" options={{ title: t('notifications.title') }} />
      <Stack.Screen name="stats" options={{ title: t('stats.settingsTitle') }} />
      <Stack.Screen name="tracking" options={{ title: t('settings.tracking') }} />
      <Stack.Screen name="import" options={{ title: t('settings.importTitle') }} />
      <Stack.Screen name="about" options={{ title: t('settings.about') }} />
      <Stack.Screen name="packs" options={{ title: t('settings.packsTitle') }} />
      <Stack.Screen name="status" options={{ title: t('settings.statusTitle') }} />
      <Stack.Screen name="instance" options={{ title: t('settings.instanceNavTitle') }} />
      <Stack.Screen name="sharing" options={{ title: t('friends.settingsTitle') }} />
      <Stack.Screen name="credits" options={{ title: t('settings.creditsTitle') }} />
      <Stack.Screen name="data" options={{ title: t('settings.myDataTitle') }} />
      <Stack.Screen name="privacy" options={{ title: t('settings.privacyTitle') }} />
      <Stack.Screen
        name="instance-connect"
        options={{
          title: t('instance.connect'),
          presentation: 'formSheet',
          sheetAllowedDetents: [0.55, 1],
          sheetGrabberVisible: true,
        }}
      />
      <Stack.Screen
        name="instance-warning"
        options={{
          title: '',
          presentation: 'formSheet',
          sheetAllowedDetents: 'fitToContents',
          sheetGrabberVisible: true,
          headerShown: false,
          // Opaque: a warning has to stay readable whatever is behind it.
          contentStyle: { backgroundColor: colors.background },
        }}
      />
      <Stack.Screen
        name="import-airtrail"
        options={{
          title: t('settings.airtrailTitle'),
          presentation: 'formSheet',
          sheetAllowedDetents: [0.65, 1],
          sheetGrabberVisible: true,
        }}
      />
      <Stack.Screen
        name="import-flighty"
        options={{
          title: t('settings.flightyTitle'),
          presentation: 'formSheet',
          sheetAllowedDetents: [0.65, 1],
          sheetGrabberVisible: true,
        }}
      />
    </Stack>
  );
}
