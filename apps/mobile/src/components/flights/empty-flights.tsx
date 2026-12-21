import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { gradient } from '@/theme/brand';
import { radius, spacing } from '@/theme/tokens';
import { Glyph } from './glyph';

const INK = '#2A0B12';

/** Cheerful first-run card: sunset gradient, a plane, one clear action. */
export function EmptyFlights({ onAdd }: { onAdd: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={[styles.card, { backgroundImage: gradient('sunset', 145) }]}>
      <View style={styles.badge}>
        <Glyph ios="airplane" fallback="✈" size={30} color={INK} />
      </View>
      <AppText variant="title" accessibilityRole="header" style={[styles.title, { color: INK }]}>
        {t('flights.emptyTitle')}
      </AppText>
      <AppText style={{ color: INK }}>{t('flights.emptyBody')}</AppText>
      <Pressable testID="flight-add" accessibilityRole="button" onPress={onAdd} style={({ pressed }) => [styles.button, { opacity: pressed ? 0.8 : 1 }]}>
        <Glyph ios="plus" fallback="+" size={16} color={INK} />
        <AppText variant="headline" style={{ color: INK }}>
          {t('flights.add')}
        </AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg + 8, padding: spacing.xl, gap: spacing.md },
  badge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(255,255,255,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-12deg' }],
  },
  title: { fontWeight: '800' },
  button: {
    marginTop: spacing.sm,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: '#FFFFFF',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xl,
    minHeight: 48,
  },
});
