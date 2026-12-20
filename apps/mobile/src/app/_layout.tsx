// Defines the background location task before anything else (headless relaunch).
import '@/tracking/task';
import '@/i18n';

import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useEffect } from 'react';
import { restoreTracking } from '@/tracking/controller';
import { useTheme } from '@/theme/use-theme';

export default function RootLayout() {
  const { scheme, colors } = useTheme();
  useEffect(() => {
    void restoreTracking();
  }, []);

  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  return (
    <ThemeProvider
      value={{
        ...base,
        colors: { ...base.colors, background: colors.background, primary: colors.accent, card: colors.surface },
      }}
    >
      <Stack screenOptions={{ headerShown: false }} />
    </ThemeProvider>
  );
}
