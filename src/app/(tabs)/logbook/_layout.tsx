import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';

export { ErrorScreen as ErrorBoundary } from '@/components/error-screen';

export default function Layout() {
  const { t } = useTranslation();
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: t('logbook.title'), headerLargeTitle: true }} />
      <Stack.Screen name="track/[id]" options={{ title: '' }} />
      <Stack.Screen name="flight/[id]" options={{ title: '' }} />
      <Stack.Screen name="badges" options={{ title: t('badges.title') }} />
      <Stack.Screen name="stickers" options={{ title: t('stickers.title') }} />
      <Stack.Screen name="stats" options={{ title: t('stats.more') }} />
      <Stack.Screen name="map" options={{ title: t('logbookMap.title') }} />
    </Stack>
  );
}
