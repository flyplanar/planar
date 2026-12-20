import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';

export default function Layout() {
  const { t } = useTranslation();
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: t('flights.title'), headerLargeTitle: true }} />
      <Stack.Screen name="add" options={{ title: t('flights.addTitle'), presentation: 'modal' }} />
      <Stack.Screen name="flight/[id]" options={{ title: '' }} />
      <Stack.Screen name="scan" options={{ title: t('scan.title'), presentation: 'modal' }} />
    </Stack>
  );
}
