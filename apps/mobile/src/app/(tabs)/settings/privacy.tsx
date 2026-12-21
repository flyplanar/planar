import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet } from 'react-native';
import { useTabBarClearance } from '@/components/tab-clearance';
import { AppText, Card } from '@/components/ui';
import { spacing } from '@/theme/tokens';

const SECTIONS = [
  { title: 'privacy.localTitle', body: 'privacy.localBody' },
  { title: 'privacy.networkTitle', body: 'privacy.networkBody' },
  { title: 'privacy.deviceTitle', body: 'privacy.deviceBody' },
  { title: 'privacy.retentionTitle', body: 'privacy.retentionBody' },
] as const;

export default function PrivacyScreen() {
  const clearance = useTabBarClearance();
  const { t } = useTranslation();

  return (
    <>
      <Stack.Screen options={{ title: t('settings.privacyTitle') }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[styles.content, clearance]}>
        <AppText muted>{t('privacy.intro')}</AppText>
        {SECTIONS.map((section) => (
          <Card key={section.title} style={styles.card}>
            <AppText variant="headline" accessibilityRole="header">
              {t(section.title)}
            </AppText>
            <AppText muted>{t(section.body)}</AppText>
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
