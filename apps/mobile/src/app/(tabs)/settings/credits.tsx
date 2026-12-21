import { Stack } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Linking, Pressable, ScrollView, StyleSheet } from 'react-native';
import { useTabBarClearance } from '@/components/tab-clearance';
import { AppText, Card } from '@/components/ui';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const SOURCES = [
  { title: 'credits.projectTitle', body: 'credits.projectBody', url: 'https://github.com/metrixmedia/planar' },
  { title: 'credits.mapTitle', body: 'credits.mapBody', url: 'https://www.openstreetmap.org/copyright' },
  { title: 'credits.airportsTitle', body: 'credits.airportsBody', url: 'https://ourairports.com/data/' },
  { title: 'credits.routesTitle', body: 'credits.routesBody', url: 'https://github.com/mrjackwills/adsbdb' },
  { title: 'credits.statusTitle', body: 'credits.statusBody', url: 'https://aerodatabox.com/terms/' },
] as const;

export default function CreditsScreen() {
  const clearance = useTabBarClearance();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [opening, setOpening] = useState(false);

  const openSource = async (url: string) => {
    if (opening) return;
    setOpening(true);
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert(t('credits.linkError'));
    } finally {
      setOpening(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: t('settings.creditsTitle') }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[styles.content, clearance]}>
        <AppText muted>{t('credits.intro')}</AppText>
        {SOURCES.map((source) => (
          <Card key={source.title} style={styles.card}>
            <AppText variant="headline" accessibilityRole="header">
              {t(source.title)}
            </AppText>
            <AppText muted>{t(source.body)}</AppText>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={t('credits.openSource', { source: t(source.title) })}
              disabled={opening}
              onPress={() => void openSource(source.url)}
              hitSlop={8}
            >
              <AppText style={{ color: colors.accent }}>{t('credits.openSourceLink')}</AppText>
            </Pressable>
          </Card>
        ))}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md },
  card: { gap: spacing.sm },
});
