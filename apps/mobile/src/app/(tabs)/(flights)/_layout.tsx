import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/theme/use-theme';

export { ErrorScreen as ErrorBoundary } from '@/components/error-screen';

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
      <Stack.Screen name="flight/[id]" options={{ title: '' }} />
      <Stack.Screen name="scan" options={{ title: t('scan.headerTitle'), presentation: 'modal' }} />
    </Stack>
  );
}
