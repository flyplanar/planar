import type { ErrorBoundaryProps } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Share, StyleSheet } from 'react-native';
import { AppText, PrimaryButton } from '@/components/ui';
import { recordError, takeLastCrash } from '@/crash/last-crash';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

/** Shown in place of a screen that failed to render: the other tabs keep working. */
export function ErrorScreen({ error, retry }: ErrorBoundaryProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  useEffect(() => {
    recordError(error, 'render');
    // Already shown here: no need for the notice at the next launch.
    return () => void takeLastCrash();
  }, [error]);
  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      <AppText variant="title" accessibilityRole="header">
        {t('crash.screenTitle')}
      </AppText>
      <AppText muted>{t('crash.screenBody')}</AppText>
      <AppText variant="caption" muted selectable>
        {error.message}
      </AppText>
      <PrimaryButton label={t('crash.retry')} onPress={() => void retry()} />
      <PrimaryButton label={t('crash.share')} onPress={() => void Share.share({ message: `${error.message}\n${error.stack ?? ''}` }).catch(() => undefined)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
});
