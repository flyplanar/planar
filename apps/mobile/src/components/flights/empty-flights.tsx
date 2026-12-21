import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { AppText, PrimaryButton } from '@/components/ui';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { Glyph } from './glyph';

/** First-run state, laid out like the system "content unavailable" view (iOS: empty-flights.ios.tsx). */
export function EmptyFlights({ onAdd }: { onAdd: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={styles.wrap}>
      <Glyph ios="airplane.departure" fallback="✈" size={44} color={colors.textMuted} />
      <AppText variant="title" accessibilityRole="header" style={styles.title}>
        {t('flights.emptyTitle')}
      </AppText>
      <AppText variant="callout" muted style={styles.center}>
        {t('flights.emptyBody')}
      </AppText>
      <PrimaryButton testID="flight-add" label={t('flights.add')} onPress={onAdd} style={styles.button} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xl, paddingVertical: spacing.xxl },
  title: { fontWeight: '700', textAlign: 'center', marginTop: spacing.sm },
  center: { textAlign: 'center' },
  button: { marginTop: spacing.md },
});
