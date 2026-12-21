import type { Badge } from '@planar/stats';
import { Link, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { brand, type GradientName } from '@/theme/brand';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { Glyph } from './glyph';
import { gradientBg, tabular } from './palette';

/** A tappable surface card with a gradient icon badge, a title and a chevron. */
function NavCard({
  href,
  tone,
  emoji,
  title,
  subtitle,
  label,
  children,
}: {
  href: Href;
  tone: GradientName;
  emoji: string;
  title: string;
  subtitle: string;
  label: string;
  children?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Link href={href} asChild>
      <Pressable accessibilityRole="button" accessibilityLabel={label}>
        {({ pressed }) => (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
            ]}
          >
            <View style={styles.row}>
              <View style={[styles.icon, gradientBg(tone, 135)]}>
                <AppText style={styles.iconText} maxFontSizeMultiplier={1.3}>
                  {emoji}
                </AppText>
              </View>
              <View style={styles.flex}>
                <AppText variant="headline">{title}</AppText>
                <AppText variant="callout" muted>
                  {subtitle}
                </AppText>
              </View>
              <Glyph name="chevron.right" fallback="›" size={15} color={colors.textMuted} />
            </View>
            {children}
          </View>
        )}
      </Pressable>
    </Link>
  );
}

/** Badges card: earned count and a colourful progress bar, with the closest badge to unlock. */
export function BadgesCard({ badges }: { badges: Badge[] }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const pct = new Intl.NumberFormat(i18n.language, { style: 'percent', maximumFractionDigits: 0 });
  const earned = badges.filter((b) => b.earnedAt !== null).length;
  const total = badges.length;
  const next = badges.filter((b) => b.earnedAt === null).sort((a, b) => b.progress - a.progress)[0];
  const subtitle = next
    ? t('logbook.badgesNext', {
        emoji: t(`badges.items.${next.id}.emoji`),
        title: t(`badges.items.${next.id}.title`),
        percent: pct.format(next.progress),
      })
    : t('logbook.badgesAllDone');
  const ratio = total ? earned / total : 0;
  return (
    <NavCard
      href="/logbook/badges"
      tone="sunset"
      emoji="🏅"
      title={t('badges.title')}
      subtitle={subtitle}
      label={`${t('badges.title')}, ${t('badges.summary', { earned, total })}. ${subtitle}`}
    >
      <View style={styles.progressRow}>
        <View style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
          <View
            style={[
              styles.bar,
              { width: `${Math.max(ratio, earned ? 0.04 : 0) * 100}%`, backgroundImage: `linear-gradient(90deg, ${brand.sunset[0]}, ${brand.dusk[0]}, ${brand.lagoon[1]})` },
            ]}
          />
        </View>
        <AppText variant="headline" style={tabular}>
          {t('badges.count', { earned, total })}
        </AppText>
      </View>
    </NavCard>
  );
}

export function MapCard() {
  const { t } = useTranslation();
  return (
    <NavCard
      href="/logbook/map"
      tone="lagoon"
      emoji="🗺️"
      title={t('logbookMap.title')}
      subtitle={t('logbookMap.cardHint')}
      label={`${t('logbookMap.title')}, ${t('logbookMap.cardHint')}`}
    />
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.lg,
    gap: spacing.md,
    minHeight: 44,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  iconText: { fontSize: 22, lineHeight: 28 },
  flex: { flex: 1, gap: 2 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  track: { flex: 1, height: 12, borderRadius: 6, overflow: 'hidden' },
  bar: { height: '100%', borderRadius: 6 },
});
