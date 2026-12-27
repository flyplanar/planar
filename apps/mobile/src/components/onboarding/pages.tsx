import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { Glyph } from '@/components/flights/glyph';
import { Globe, type GlobeAirport, type GlobeRoute } from '@/components/logbook/globe';
import { TowerScene } from '@/components/instance/tower-scene';
import { brand, routeColor } from '@/theme/brand';
import { palette, radius, spacing } from '@/theme/tokens';

/** SF Rounded on iOS; the system font elsewhere. */
export const ROUNDED = 'ui-rounded';

export function PageText({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.text}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.25} style={styles.title}>
        {title}
      </Text>
      <Text maxFontSizeMultiplier={1.35} style={styles.body}>
        {body}
      </Text>
    </View>
  );
}

function Check({ label, size, index, shown }: { label: string; size: string; index: number; shown: boolean }) {
  const reducedMotion = useReducedMotion();
  const pop = useSharedValue(0);
  useEffect(() => {
    pop.set(shown ? (reducedMotion ? 1 : withDelay(350 + index * 260, withSpring(1, { damping: 11, stiffness: 190 }))) : 0);
  }, [shown, index, pop, reducedMotion]);
  const mark = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));
  return (
    <View style={styles.check}>
      <View style={styles.checkSlot}>
        <Animated.View style={[styles.checkMark, mark]}>
          <Glyph ios="checkmark" fallback="✓" size={11} color="#FFFFFF" />
        </Animated.View>
      </View>
      <Text maxFontSizeMultiplier={1.2} style={styles.checkLabel}>
        {label}
      </Text>
      <Text maxFontSizeMultiplier={1.2} style={styles.checkSize}>
        {size}
      </Text>
    </View>
  );
}

/** A flight getting ready: what Planar downloads, ticked off one by one. */
export function PreparedFlight({ shown }: { shown: boolean }) {
  const { t, i18n } = useTranslation();
  const mb = (value: number) => `${new Intl.NumberFormat(i18n.language).format(value)} ${i18n.language.startsWith('fr') ? 'Mo' : 'MB'}`;
  return (
    <View style={styles.ticket} accessible accessibilityLabel={t('onboarding.prepareA11y')}>
      <View style={styles.ticketRoute}>
        <Text allowFontScaling={false} style={styles.code}>
          NCE
        </Text>
        <View style={styles.ticketLine} />
        <Glyph ios="airplane" fallback="✈" size={18} color={brand.sunset[1]} />
        <View style={styles.ticketLine} />
        <Text allowFontScaling={false} style={styles.code}>
          HND
        </Text>
      </View>
      <Check index={0} shown={shown} label={t('onboarding.prepareMap')} size={mb(51)} />
      <Check index={1} shown={shown} label={t('onboarding.prepareTerrain')} size={mb(11)} />
      <Check index={2} shown={shown} label={t('onboarding.preparePlaces')} size={mb(0.4)} />
    </View>
  );
}

const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);

/** A number driven by the page position, written natively so it follows the finger. */
function Dial({ page, to, step, unit, label, align }: {
  page: SharedValue<number>;
  to: number;
  step: number;
  unit: string;
  label: string;
  align: 'left' | 'right';
}) {
  const animatedProps = useAnimatedProps(() => {
    const raw = interpolate(page.get(), [0.15, 1, 1.9], [0, to, to], Extrapolation.CLAMP);
    const digits = String(Math.round(raw / step) * step);
    const text = digits.length > 3 ? `${digits.slice(0, -3)} ${digits.slice(-3)}` : digits;
    return { text, defaultValue: text } as object;
  });
  return (
    <View style={align === 'right' ? styles.dialRight : undefined}>
      <Text maxFontSizeMultiplier={1.2} style={styles.dialLabel}>
        {label}
      </Text>
      <View style={styles.dialRow}>
        <AnimatedTextInput
          editable={false}
          pointerEvents="none"
          allowFontScaling={false}
          underlineColorAndroid="transparent"
          style={[styles.dialValue, { textAlign: align }]}
          animatedProps={animatedProps}
        />
        <Text allowFontScaling={false} style={styles.dialUnit}>
          {unit}
        </Text>
      </View>
    </View>
  );
}

/** Altitude and speed climbing with the swipe, like the In flight tab does on board. */
export function LiveDials({ page }: { page: SharedValue<number> }) {
  const { t } = useTranslation();
  return (
    <View style={styles.dials} accessible accessibilityLabel={t('onboarding.flyA11y')}>
      <View style={styles.airplaneMode}>
        <Glyph ios="airplane" fallback="✈" size={14} color="#FFFFFF" />
        <Text maxFontSizeMultiplier={1.2} style={styles.airplaneModeText}>
          {t('onboarding.airplaneMode')}
        </Text>
      </View>
      <View style={styles.dialsRow}>
        <Dial page={page} to={36000} step={100} unit={t('units.ft')} label={t('inflight.altitudeShort')} align="left" />
        <Dial page={page} to={485} step={1} unit={t('units.kt')} label={t('inflight.groundSpeed')} align="right" />
      </View>
    </View>
  );
}

const PLACES = {
  NCE: [43.66, 7.21],
  CDG: [49.01, 2.55],
  HND: [35.55, 139.78],
  JFK: [40.64, -73.78],
  DOH: [25.27, 51.61],
  DPS: [-8.75, 115.17],
  GRU: [-23.43, -46.47],
  CPT: [-33.97, 18.6],
  KEF: [63.98, -22.6],
} as const;
type Place = keyof typeof PLACES;
const LEGS: [Place, Place][] = [['NCE', 'CDG'], ['CDG', 'HND'], ['CDG', 'JFK'], ['NCE', 'DOH'], ['DOH', 'DPS'], ['JFK', 'GRU'], ['CDG', 'CPT'], ['KEF', 'CDG']];
const point = (code: Place) => ({ latitude: PLACES[code][0], longitude: PLACES[code][1] });
const ROUTES: GlobeRoute[] = LEGS.map(([from, to]) => ({ id: `${from}-${to}`, coordinates: [point(from), point(to)], color: routeColor(from, to) }));
const AIRPORTS: GlobeAirport[] = (Object.keys(PLACES) as Place[]).map((id) => ({ id, ...point(id), color: '#FFFFFF' }));

/** The logbook's globe with a few example trips; swipes go through to the pages. */
export function ExampleGlobe({ height }: { height: number }) {
  const { t } = useTranslation();
  return (
    <View pointerEvents="none">
      <Globe routes={ROUTES} airports={AIRPORTS} initialCenter={{ latitude: 28, longitude: 20 }} height={height} accessibilityLabel={t('onboarding.globeA11y')} />
    </View>
  );
}

/** The user's phone and their own instance, the same tower as on its settings page: it lights up with the page. */
export function InstanceTower({ shown, height }: { shown: boolean; height: number }) {
  const { t } = useTranslation();
  const [width, setWidth] = useState(0);
  return (
    <View
      accessible
      accessibilityLabel={t('onboarding.instanceA11y')}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[styles.tower, { height }]}
    >
      <TowerScene width={width} height={height} awake={shown} />
    </View>
  );
}

const styles = StyleSheet.create({
  tower: { borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden' },
  text: { gap: spacing.sm },
  title: { fontFamily: ROUNDED, fontSize: 34, lineHeight: 38, fontWeight: '800', letterSpacing: -0.4, color: '#FFFFFF' },
  body: { fontSize: 17, lineHeight: 24, color: '#FFFFFFE0' },
  ticket: {
    alignSelf: 'flex-start',
    width: 268,
    backgroundColor: palette.light.surface,
    borderRadius: 26,
    borderCurve: 'continuous',
    padding: spacing.lg,
    gap: 10,
    transform: [{ rotate: '-4deg' }],
    boxShadow: '0 14px 34px rgba(70, 12, 50, 0.35)',
  },
  ticketRoute: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: 2 },
  ticketLine: { flex: 1, height: 2, borderRadius: 1, backgroundColor: palette.light.border },
  code: { fontFamily: ROUNDED, fontSize: 26, lineHeight: 30, fontWeight: '800', color: palette.light.text },
  check: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkSlot: { width: 20, height: 20, borderRadius: 10, backgroundColor: palette.light.surfaceMuted },
  checkMark: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#14A57C' },
  checkLabel: { flex: 1, fontSize: 15, fontWeight: '600', color: palette.light.text },
  checkSize: { fontSize: 13, color: palette.light.textMuted, fontVariant: ['tabular-nums'] },
  dials: { gap: spacing.md },
  dialsRow: { flexDirection: 'row', justifyContent: 'space-between' },
  dialRight: { alignItems: 'flex-end' },
  dialLabel: { fontSize: 14, fontWeight: '600', color: '#FFFFFFD0' },
  dialRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  dialValue: { fontFamily: ROUNDED, fontSize: 46, fontWeight: '800', letterSpacing: -1, color: '#FFFFFF', padding: 0, fontVariant: ['tabular-nums'] },
  dialUnit: { fontFamily: ROUNDED, fontSize: 20, fontWeight: '700', color: '#FFFFFFD0' },
  airplaneMode: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.pill,
    backgroundColor: '#FF8A1F',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  airplaneModeText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
});
