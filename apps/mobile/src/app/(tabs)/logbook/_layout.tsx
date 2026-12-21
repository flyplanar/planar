import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';

export default function Layout() {
  const { t } = useTranslation();
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: t('logbook.title'), headerLargeTitle: true }} />
      <Stack.Screen name="track/[id]" options={{ title: '' }} />
      <Stack.Screen name="flight/[id]" options={{ title: '' }} />
      <Stack.Screen name="badges" options={{ title: t('badges.title') }} />
      <Stack.Screen name="map" options={{ title: t('logbookMap.title') }} />
    </Stack>
  );
}
