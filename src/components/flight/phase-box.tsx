import { convertAltitude, convertSpeed, type FlightLegName, type FlightMoment, type FlightStatusReport } from '@planar/shared';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { countdownLabel } from '@/components/flights/flight-meta';
import { formatKm } from '@/components/format';
import { AppText } from '@/components/ui';
import type { FlightRow } from '@/db/flights';
import { useLiveAircraft } from '@/providers/live-aircraft';
import { useSettings } from '@/settings/store';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { Glyph } from './glyph';
import { phaseColor, phaseText } from './moment';
import type { FlightView } from './view';

const DAY = 86_400_000;
const M_PER_FT = 0.3048;
const MPS_PER_KT = 0.514444;

/** A flight long over needs no box: its real times are right below. */
function isOldNews(moment: FlightMoment, flight: FlightRow, now: number): boolean {
  if (moment.kind !== 'arrived' && moment.kind !== 'assumedLanded') return false;
  return moment.at !== null ? now - moment.at > DAY : now - Date.parse(`${flight.departure_date}T00:00:00Z`) > 2 * DAY;
}

/** Where the flight stands, in the colour of its phase, with what comes next and the position of the aircraft. */
export function PhaseBox({ flight, report, view, city, now }: { flight: FlightRow; report: FlightStatusReport | null | undefined; view: FlightView; city: string; now: number }) {
  const { t } = useTranslation();
  const { scheme } = useTheme();
  const { moment, position } = view;
  if (isOldNews(moment, flight, now)) return null;
  const leg: FlightLegName | null = position?.leg ?? null;
  const { tone, icon, title, detail } = phaseText(moment, { leg, city, countdown: countdownLabel(flight, report, new Date(now), t), report }, now, t);
  const [background, color] = phaseColor[scheme][tone];
  return (
    <View style={[styles.box, { backgroundColor: background }]}>
      <View style={styles.head} accessible accessibilityLiveRegion="polite" accessibilityLabel={[title, detail].filter(Boolean).join(', ')}>
        <Glyph ios={icon.ios} fallback={icon.fallback} size={24} color={color} />
        <View style={styles.text}>
          <AppText style={[styles.title, { color }]}>{title}</AppText>
          {detail ? (
            <AppText variant="callout" style={[styles.detail, { color }]}>
              {detail}
            </AppText>
          ) : null}
        </View>
      </View>
      {position && view.toGoM !== null ? <Position flight={flight} view={view} color={color} now={now} /> : null}
    </View>
  );
}

function Position({ flight, view, color, now }: { flight: FlightRow; view: FlightView; color: string; now: number }) {
  const { t, i18n } = useTranslation();
  const altitudeUnit = useSettings((s) => s.altitudeUnit);
  const speedUnit = useSettings((s) => s.speedUnit);
  const source = useLiveAircraft(flight.id)?.source ?? '';
  const { altitudeFt, groundSpeedKt, t: at } = view.position!;
  const number = (value: number, step: number) => (Math.round(value / step) * step).toLocaleString(i18n.language);
  const minutes = Math.floor((now - at) / 60_000);
  const values = [
    altitudeFt !== null ? { key: 'altitude', label: t('phase.altitude'), value: `${number(convertAltitude(altitudeFt * M_PER_FT, altitudeUnit), 10)} ${t(`units.${altitudeUnit}`)}` } : null,
    groundSpeedKt !== null ? { key: 'speed', label: t('phase.speed'), value: `${number(convertSpeed(groundSpeedKt * MPS_PER_KT, speedUnit), 1)} ${t(`units.${speedUnit}`)}` } : null,
    { key: 'left', label: t('phase.left'), value: formatKm(view.toGoM!, i18n.language) },
  ].filter((value) => value !== null);
  return (
    <View style={styles.position}>
      <View style={styles.values}>
        {values.map(({ key, label, value }) => (
          <View key={key} style={styles.value} accessible accessibilityLabel={`${label}, ${value}`}>
            <AppText variant="callout" numberOfLines={1} adjustsFontSizeToFit style={[styles.number, { color }]}>
              {value}
            </AppText>
            <AppText variant="caption" numberOfLines={1} style={[styles.label, { color }]}>
              {label}
            </AppText>
          </View>
        ))}
      </View>
      <AppText variant="caption" style={[styles.label, { color }]}>
        {t('phase.livePosition', { age: minutes < 1 ? t('incoming.justSeen') : t('incoming.minutesAgo', { count: minutes }), source })}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.lg, borderCurve: 'continuous', paddingHorizontal: spacing.lg, paddingVertical: spacing.md + 2, gap: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  text: { flex: 1, minWidth: 0, gap: 1 },
  title: { fontSize: 20, lineHeight: 25, fontWeight: '700', fontVariant: ['tabular-nums'] },
  detail: { fontWeight: '500', fontVariant: ['tabular-nums'], opacity: 0.9 },
  position: { gap: spacing.sm },
  values: { flexDirection: 'row', gap: spacing.md },
  value: { flex: 1, minWidth: 0 },
  number: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  label: { opacity: 0.85 },
});
