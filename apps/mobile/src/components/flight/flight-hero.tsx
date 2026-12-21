import { distanceM, estimateBlockMinutes, formatDuration, type FlightStatusReport } from '@planar/shared';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { formatFlightDate, formatKm } from '@/components/format';
import type { FlightRow } from '@/db/flights';
import { brand, gradient } from '@/theme/brand';
import { spacing } from '@/theme/tokens';
import { Glyph } from './glyph';
import { heroGradient, phaseOf, roundedFace, withAlpha, type Phase } from './look';

const INK = '#FFFFFF';
/** Darkens the lower half a little so white text stays readable on the light end of a gradient. */
const SHADE = 'linear-gradient(180deg, rgba(0, 0, 0, 0) 0%, rgba(0, 0, 0, 0.24) 100%)';

/** Colourful header of the flight sheet: number, date, big route codes, phase and quick facts. */
export function FlightHero({ flight, report }: { flight: FlightRow; report: FlightStatusReport | null | undefined }) {
  const { t, i18n } = useTranslation();
  const tone = heroGradient(report);
  const phase = phaseOf(report, flight.departure_date);
  const dist = distanceM({ lat: flight.dep_lat, lon: flight.dep_lon }, { lat: flight.arr_lat, lon: flight.arr_lon });
  const number = flight.carrier && flight.number ? `${flight.carrier} ${flight.number}` : null;
  const status = report ? (report.mayBeCancelled ? t('status.mayBeCancelled') : t(`status.values.${report.status}`)) : null;
  const date = formatFlightDate(flight.departure_date, i18n.language);

  return (
    <View style={[styles.shadow, { boxShadow: `0 12px 28px ${withAlpha(brand[tone][1], 0.35)}` }]}>
      <View style={[styles.hero, { backgroundImage: `${SHADE}, ${gradient(tone, 135)}` }]}>
        <View pointerEvents="none" style={[styles.ring, styles.ringBig]} />
        <View pointerEvents="none" style={[styles.ring, styles.ringSmall]} />

        <View style={styles.topRow}>
          {number ? (
            <View style={styles.pill} accessible accessibilityLabel={t('flightSheet.flightLabel', { number })}>
              <Glyph ios="airplane" fallback="✈" size={13} color={INK} />
              <Text style={[styles.pillText, styles.tabular]} maxFontSizeMultiplier={1.6}>
                {number}
              </Text>
            </View>
          ) : null}
          <Text style={[styles.small, styles.flex]} numberOfLines={2} maxFontSizeMultiplier={1.6}>
            {date}
          </Text>
          {status ? (
            <View style={[styles.pill, styles.statusPill]} accessible accessibilityLabel={status} accessibilityLiveRegion="polite">
              <View style={[styles.statusDot, { backgroundColor: brand[tone][1] }]} />
              <Text style={[styles.pillText, styles.statusText]} maxFontSizeMultiplier={1.6}>
                {status}
              </Text>
            </View>
          ) : null}
        </View>

        <View
          accessible
          accessibilityRole="header"
          accessibilityLabel={`${t('flightSheet.routeLabel', { from: flight.dep_name, to: flight.arr_name })}. ${t(`flightSheet.phase.${phase}`)}`}
          style={styles.route}
        >
          <View style={styles.codesRow}>
            <Text style={styles.code} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} maxFontSizeMultiplier={1.3}>
              {flight.dep_code}
            </Text>
            <Track phase={phase} />
            <Text style={[styles.code, styles.right]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} maxFontSizeMultiplier={1.3}>
              {flight.arr_code}
            </Text>
          </View>
          <View style={styles.namesRow}>
            <Text style={[styles.city, styles.flex]} numberOfLines={2} maxFontSizeMultiplier={1.6}>
              {flight.dep_name}
            </Text>
            <Text style={[styles.city, styles.flex, styles.right]} numberOfLines={2} maxFontSizeMultiplier={1.6}>
              {flight.arr_name}
            </Text>
          </View>
        </View>

        <View style={styles.chips}>
          <HeroChip ios="ruler" fallback="↔" label={t('flights.distance')} value={formatKm(dist, i18n.language)} />
          <HeroChip ios="clock" fallback="◷" label={t('flights.duration')} value={formatDuration(estimateBlockMinutes(dist))} />
          {flight.seat ? <HeroChip ios="chair.fill" fallback="◼" label={t('flightSheet.seat')} value={flight.seat} /> : null}
        </View>
      </View>
    </View>
  );
}

/** Dot — line — plane — line — dot; the plane sits where the flight is. */
function Track({ phase }: { phase: Phase }) {
  const travelled = phase === 'before' ? 0 : 1;
  const left = phase === 'done' ? 0 : 1;
  return (
    <View style={styles.track} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={[styles.node, styles.nodeFull]} />
      <View style={[styles.line, styles.lineDone, { flexGrow: travelled }]} />
      <View style={styles.plane}>
        <Glyph ios="airplane" fallback="✈" size={20} color={INK} />
      </View>
      <View style={[styles.line, styles.lineTodo, { flexGrow: left }]} />
      <View style={[styles.node, phase === 'done' ? styles.nodeFull : styles.nodeHollow]} />
    </View>
  );
}

function HeroChip({ ios, fallback, label, value }: { ios: Parameters<typeof Glyph>[0]['ios']; fallback: string; label: string; value: string }) {
  return (
    <View style={styles.chip} accessible accessibilityLabel={`${label}, ${value}`}>
      <Glyph ios={ios} fallback={fallback} size={15} color={INK} />
      <View>
        <Text style={styles.chipLabel} maxFontSizeMultiplier={1.6}>
          {label}
        </Text>
        <Text style={[styles.chipValue, styles.tabular]} maxFontSizeMultiplier={1.6}>
          {value}
        </Text>
      </View>
    </View>
  );
}

const textShadow = { textShadowColor: 'rgba(0, 0, 0, 0.22)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 } as const;

const styles = StyleSheet.create({
  shadow: { borderRadius: 28 },
  hero: { borderRadius: 28, overflow: 'hidden', padding: spacing.lg, paddingBottom: spacing.lg + 2, gap: spacing.lg, borderCurve: 'continuous' },
  ring: { position: 'absolute', borderRadius: 999, borderColor: 'rgba(255, 255, 255, 0.14)' },
  ringBig: { width: 240, height: 240, top: -110, right: -80, borderWidth: 26 },
  ringSmall: { width: 96, height: 96, bottom: -40, left: '38%', borderWidth: 14, borderColor: 'rgba(255, 255, 255, 0.1)' },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  flex: { flex: 1 },
  right: { textAlign: 'right' },
  tabular: { fontVariant: ['tabular-nums'] },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
  },
  statusPill: { backgroundColor: 'rgba(255, 255, 255, 0.92)', borderColor: 'transparent' },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { color: brand.night[0] },
  pillText: { color: INK, fontSize: 14, lineHeight: 18, fontWeight: '700', fontFamily: roundedFace },
  small: { color: INK, fontSize: 14, lineHeight: 18, fontWeight: '600', opacity: 0.95, ...textShadow },
  route: { gap: 2 },
  codesRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  code: { color: INK, fontSize: 50, lineHeight: 56, fontWeight: '900', letterSpacing: 1, fontFamily: roundedFace, minWidth: 60, maxWidth: '42%', ...textShadow },
  namesRow: { flexDirection: 'row', gap: spacing.lg },
  city: { color: INK, fontSize: 15, lineHeight: 19, fontWeight: '600', opacity: 0.95, ...textShadow },
  track: { flex: 1, minWidth: 48, flexDirection: 'row', alignItems: 'center' },
  node: { width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: INK },
  nodeFull: { backgroundColor: INK },
  nodeHollow: { backgroundColor: 'transparent' },
  line: { height: 3, flexBasis: 0, borderRadius: 2 },
  lineDone: { backgroundColor: INK },
  lineTodo: { backgroundColor: 'rgba(255, 255, 255, 0.4)' },
  plane: { paddingHorizontal: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.md,
    paddingRight: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: 18,
    borderTopLeftRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  chipLabel: { color: INK, fontSize: 11, lineHeight: 14, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6, opacity: 0.9 },
  chipValue: { color: INK, fontSize: 18, lineHeight: 22, fontWeight: '800', fontFamily: roundedFace },
});
