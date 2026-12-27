import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';

export { ErrorScreen as ErrorBoundary } from '@/components/error-screen';

/** An invitation opened from its link still has the friends map beneath it. */
export const unstable_settings = { anchor: 'index' };

export default function Layout() {
  const { t } = useTranslation();
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: t('friends.title'), headerShown: false }} />
      <Stack.Screen name="list" options={{ title: t('friends.settingsTitle') }} />
      <Stack.Screen name="[id]" options={{ title: '' }} />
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
