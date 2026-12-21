import { formatDuration } from '@planar/shared';
import type { YearRecap } from '@planar/stats';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { formatKm } from '@/components/format';
import { AppText } from '@/components/ui';
import { brand } from '@/theme/brand';
import { radius, spacing } from '@/theme/tokens';
import { Glyph } from './glyph';
import { gradientBg, inkOn, tabular } from './palette';

const ink = inkOn.night;

/** "Your year in the air": the logbook cover, on the night gradient, with stickers. */
export function YearHero({
  recap,
  years,
  onPickYear,
  onShare,
  onShareImage,
}: {
  recap: YearRecap;
  years: number[];
  onPickYear: (year: number) => void;
  onShare: () => void;
  onShareImage: () => void;
}) {
  const { t, i18n } = useTranslation();
  const nf = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 0 });
  const distance = formatKm(recap.distanceM, i18n.language);
  const airborne = formatDuration(recap.airborneS / 60);
  const longest = recap.longest
    ? `${recap.longest.from && recap.longest.to ? `${recap.longest.from}–${recap.longest.to} · ` : ''}${formatKm(recap.longest.distanceM, i18n.language)}`
    : null;

  return (
    <View style={[styles.hero, gradientBg('night', 160)]}>
      {/* Decorative flight path and plane, behind the content. */}
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
        <View style={styles.path} />
        <View style={styles.plane}>
          <Glyph name="airplane" fallback="✈︎" size={96} color="rgba(255,255,255,0.08)" />
        </View>
        <View style={[styles.dot, { top: 22, right: 120, backgroundColor: brand.sunset[0] }]} />
        <View style={[styles.dot, { top: 64, right: 34, backgroundColor: brand.lagoon[0] }]} />
        <View style={[styles.dot, styles.dotSmall, { top: 40, right: 74, backgroundColor: brand.meadow[0] }]} />
      </View>

      <View style={[styles.tag, { backgroundColor: ink.chip }]}>
        <Glyph name="book.closed.fill" fallback="📒" size={13} color={brand.sunset[0]} />
        <AppText variant="caption" style={{ color: ink.text }}>
          {t('logbook.journal')}
        </AppText>
      </View>

      <AppText variant="title" accessibilityRole="header" style={{ color: ink.text }}>
        {t('logbook.heroTitle')}
      </AppText>

      {years.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          accessibilityRole="radiogroup"
          accessibilityLabel={t('logbook.recapYearSelector')}
          contentContainerStyle={styles.years}
        >
          {years.map((y) => {
            const selected = y === recap.year;
            return (
              <Pressable
                key={y}
                accessibilityRole="radio"
                accessibilityLabel={t('logbook.recap', { year: y })}
                accessibilityState={{ selected }}
                onPress={() => onPickYear(y)}
                style={({ pressed }) => [
                  styles.yearChip,
                  { backgroundColor: selected ? '#FFFFFF' : ink.chip, opacity: pressed ? 0.75 : 1 },
                ]}
              >
                <AppText variant="headline" style={[tabular, { color: selected ? brand.night[0] : ink.text }]}>
                  {y}
                </AppText>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : (
        <AppText variant="headline" style={[tabular, { color: ink.soft }]}>
          {recap.year}
        </AppText>
      )}

      <View accessible accessibilityLabel={`${t('logbook.recapFlights')}, ${nf.format(recap.flights)}`} style={styles.flightsRow}>
        <AppText variant="display" numberOfLines={1} adjustsFontSizeToFit style={[styles.huge, tabular, { color: ink.text }]}>
          {nf.format(recap.flights)}
        </AppText>
        <AppText variant="title" style={[styles.hugeUnit, { color: brand.sunset[0] }]}>
          {t('logbook.heroFlightsUnit', { count: recap.flights })}
        </AppText>
      </View>

      <View style={styles.trio}>
        <HeroStat label={t('logbook.heroDistance')} value={distance} accent={brand.lagoon[0]} />
        <HeroStat label={t('logbook.heroAirborne')} value={airborne} accent={brand.meadow[0]} />
        <HeroStat label={t('logbook.recapAirports')} value={nf.format(recap.airports)} accent={brand.sunset[0]} />
        <HeroStat label={t('logbook.recapCountriesFlown')} value={nf.format(recap.countriesFlown)} accent={brand.lagoon[1]} />
      </View>

      <AppText variant="caption" style={{ color: ink.soft }}>
        {t('logbook.recapCountriesVisited')}: {nf.format(recap.countriesVisited)} · {t('logbook.recapNightFlights')}: {nf.format(recap.nightFlights)}
        {recap.favoriteAirport ? ` · ${t('logbook.recapFavoriteAirport')}: ${recap.favoriteAirport.code}` : ''}
      </AppText>
      {recap.companies.length || recap.aircraftTypes.length ? (
        <AppText variant="caption" style={{ color: ink.soft }}>
          {[recap.companies.length ? `${t('logbook.recapCompanies')}: ${recap.companies.slice(0, 3).join(', ')}` : '', recap.aircraftTypes.length ? `${t('logbook.recapAircraftTypes')}: ${recap.aircraftTypes.slice(0, 3).join(', ')}` : ''].filter(Boolean).join(' · ')}
        </AppText>
      ) : null}

      {recap.topRoute || longest || recap.shortest || recap.badges.length ? (
        <View style={styles.stickers}>
          {recap.topRoute ? (
            <Sticker
              tone="sunset"
              tilt="-3deg"
              emoji="🔁"
              text={`${recap.topRoute.route} ×${recap.topRoute.count}`}
              label={`${t('logbook.recapTopRoute')}: ${recap.topRoute.route}, ×${recap.topRoute.count}`}
            />
          ) : null}
          {longest ? (
            <Sticker tone="meadow" tilt="2deg" emoji="📏" text={longest} label={`${t('logbook.recapLongest')}: ${longest}`} />
          ) : null}
          {recap.shortest ? (
            <Sticker
              tone="lagoon"
              tilt="-2deg"
              emoji="🛫"
              text={`${recap.shortest.from && recap.shortest.to ? `${recap.shortest.from}–${recap.shortest.to} · ` : ''}${formatKm(recap.shortest.distanceM, i18n.language)}`}
              label={`${t('logbook.recapShortest')}: ${formatKm(recap.shortest.distanceM, i18n.language)}`}
            />
          ) : null}
          {recap.badges.length ? (
            <Sticker
              tone="lagoon"
              tilt="-1.5deg"
              emoji={recap.badges.map((id) => t(`badges.items.${id}.emoji`)).join(' ')}
              label={t('logbook.recapBadges', { list: recap.badges.map((id) => t(`badges.items.${id}.title`)).join(', ') })}
            />
          ) : null}
        </View>
      ) : null}

      <View style={styles.shareRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('logbook.shareRecap')}
          onPress={onShare}
          style={({ pressed }) => [styles.share, { opacity: pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] }]}
        >
          <Glyph name="square.and.arrow.up" fallback="↗" size={17} color={brand.night[0]} />
          <AppText variant="headline" style={{ color: brand.night[0] }}>
            {t('logbook.shareRecap')}
          </AppText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('logbook.shareRecapImage')}
          onPress={onShareImage}
          style={({ pressed }) => [styles.share, styles.imageShare, { opacity: pressed ? 0.8 : 1 }]}
        >
          <Glyph name="photo" fallback="▧" size={17} color={ink.text} />
          <AppText variant="headline" style={{ color: ink.text }}>
            {t('logbook.shareRecapImage')}
          </AppText>
        </Pressable>
      </View>
    </View>
  );
}

function HeroStat({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <View accessible accessibilityLabel={`${label}, ${value}`} style={styles.heroStat}>
      <View style={[styles.heroStatBar, { backgroundColor: accent }]} />
      <AppText variant="headline" numberOfLines={1} adjustsFontSizeToFit style={[styles.heroStatValue, tabular, { color: ink.text }]}>
        {value}
      </AppText>
      <AppText variant="caption" numberOfLines={2} style={{ color: ink.soft }}>
        {label}
      </AppText>
    </View>
  );
}

function Sticker({
  tone,
  tilt,
  emoji,
  text,
  label,
}: {
  tone: 'sunset' | 'meadow' | 'lagoon';
  tilt: string;
  emoji: string;
  text?: string;
  label: string;
}) {
  return (
    <View accessible accessibilityLabel={label} style={[styles.sticker, gradientBg(tone, 120), { transform: [{ rotate: tilt }] }]}>
      <AppText variant="callout" maxFontSizeMultiplier={2}>
        {emoji}
      </AppText>
      {text ? (
        <AppText variant="callout" maxFontSizeMultiplier={2} style={[styles.stickerText, tabular, { color: inkOn[tone].text }]}>
          {text}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderRadius: 28,
    padding: spacing.xl,
    gap: spacing.md,
    overflow: 'hidden',
    borderCurve: 'continuous',
  },
  path: {
    position: 'absolute',
    top: 70,
    right: -40,
    width: 260,
    height: 160,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.18)',
    borderTopLeftRadius: 200,
  },
  plane: { position: 'absolute', top: 8, right: 8, transform: [{ rotate: '-20deg' }] },
  dot: { position: 'absolute', width: 10, height: 10, borderRadius: 5 },
  dotSmall: { width: 6, height: 6, borderRadius: 3 },
  tag: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
  },
  years: { gap: spacing.sm },
  yearChip: {
    minHeight: 44,
    minWidth: 64,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flightsRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, marginTop: spacing.xs },
  huge: { fontSize: 76, lineHeight: 84, fontWeight: '800', letterSpacing: -2 },
  hugeUnit: { fontWeight: '800' },
  trio: { flexDirection: 'row', gap: spacing.md },
  heroStat: { flex: 1, gap: 2 },
  heroStatBar: { width: 22, height: 4, borderRadius: 2, marginBottom: spacing.xs },
  heroStatValue: { fontSize: 20, lineHeight: 26, fontWeight: '800' },
  stickers: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  sticker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  stickerText: { fontWeight: '700' },
  share: {
    marginTop: spacing.sm,
    minHeight: 50,
    borderRadius: radius.pill,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
  },
  shareRow: { gap: spacing.sm },
  imageShare: { marginTop: 0, backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.32)' },
});
