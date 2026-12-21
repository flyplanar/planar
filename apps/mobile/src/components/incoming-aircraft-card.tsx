import { distanceM, type FlightStatusReport, type IncomingAircraft } from '@planar/shared';
import { useFocusEffect } from 'expo-router';
import type { TFunction } from 'i18next';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import type { FlightRow } from '@/db/flights';
import { loadIncomingAircraft } from '@/providers/incoming-aircraft';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { Glyph } from './flight/glyph';
import { withAlpha } from './flight/look';
import { AppText, Card } from './ui';

/** Positions older than this are not shown as current. */
const STALE_AFTER_S = 900;

function isNearDeparture(date: string): boolean {
  const [year, month, day] = date.split('-').map(Number);
  const departure = new Date(year!, month! - 1, day!).getTime();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return departure >= today.getTime() && departure <= today.getTime() + 86_400_000;
}

function positionAge(seconds: number | null, t: TFunction): string {
  if (seconds === null) return t('incoming.unknownAge');
  if (seconds < 60) return t('incoming.justSeen');
  if (seconds < 3600) return t('incoming.minutesAgo', { count: Math.floor(seconds / 60) });
  return t('incoming.hoursAgo', { count: Math.floor(seconds / 3600) });
}

/** Where the aircraft due to operate today's flight is now, from public ADS-B data (never stored). */
export function IncomingAircraftCard({ flight, report }: { flight: FlightRow; report: FlightStatusReport | null | undefined }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [aircraft, setAircraft] = useState<IncomingAircraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const registration = report?.aircraft?.registration;
  const blockedByProvider = report?.provider === 'flightaware';

  const refresh = useCallback(async () => {
    if (!registration || blockedByProvider || !isNearDeparture(flight.departure_date)) return;
    setBusy(true);
    setError(false);
    try {
      setAircraft(await loadIncomingAircraft(registration));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }, [blockedByProvider, flight.departure_date, registration]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  if (!registration || !isNearDeparture(flight.departure_date)) return null;

  const fresh = aircraft && aircraft.positionAgeSeconds !== null && aircraft.positionAgeSeconds <= STALE_AFTER_S ? aircraft : null;
  const km = fresh ? Math.round(distanceM({ lat: fresh.latitude, lon: fresh.longitude }, { lat: flight.dep_lat, lon: flight.dep_lon }) / 1000) : null;

  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <View style={[styles.iconTile, { backgroundColor: withAlpha(colors.accent, 0.12) }]}>
          <Glyph ios="airplane.arrival" fallback="✈" size={20} color={colors.accent} />
        </View>
        <View style={styles.flex}>
          <AppText variant="headline" accessibilityRole="header">
            {t('incoming.title')}
          </AppText>
          <AppText variant="caption" muted>
            {[registration, aircraft?.type, aircraft?.callsign ? t('incoming.callsign', { callsign: aircraft.callsign }) : null].filter(Boolean).join(' · ')}
          </AppText>
        </View>
        {busy ? <ActivityIndicator size="small" color={colors.accent} accessibilityLabel={t('incoming.loading')} /> : null}
      </View>

      {blockedByProvider ? (
        <AppText variant="callout" muted>
          {t('incoming.flightAwareUnavailable')}
        </AppText>
      ) : error ? (
        <View style={styles.row} accessible accessibilityLiveRegion="polite">
          <Glyph ios="exclamationmark.triangle.fill" fallback="⚠" size={14} color={colors.warning} />
          <AppText variant="callout" style={[styles.flex, { color: colors.warning }]}>
            {t('incoming.error')}
          </AppText>
        </View>
      ) : fresh ? (
        <>
          <AppText variant="title" accessibilityLiveRegion="polite">
            {t('incoming.distance', { km: km?.toLocaleString(i18n.language) })}
          </AppText>
          <View style={styles.stats}>
            {fresh.altitudeFt !== null ? (
              <Stat ios="arrow.up.right" fallback="↗" text={t('incoming.altitude', { feet: Math.round(fresh.altitudeFt).toLocaleString(i18n.language) })} />
            ) : null}
            {fresh.groundSpeedKt !== null ? <Stat ios="speedometer" fallback="◔" text={t('incoming.speed', { knots: Math.round(fresh.groundSpeedKt) })} /> : null}
          </View>
          <AppText variant="caption" muted>
            {t('incoming.position', { lat: fresh.latitude.toFixed(2), lon: fresh.longitude.toFixed(2), age: positionAge(fresh.positionAgeSeconds, t) })}
          </AppText>
        </>
      ) : aircraft ? (
        <AppText variant="callout" muted>
          {t('incoming.stale', { age: positionAge(aircraft.positionAgeSeconds, t) })}
        </AppText>
      ) : !busy ? (
        <AppText variant="callout" muted>
          {t('incoming.notFound')}
        </AppText>
      ) : null}

      <AppText variant="caption" muted>
        {t('incoming.attribution')}
      </AppText>
    </Card>
  );
}

function Stat({ ios, fallback, text }: { ios: 'arrow.up.right' | 'speedometer'; fallback: string; text: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.stat, { backgroundColor: colors.surfaceMuted }]} accessible accessibilityLabel={text}>
      <Glyph ios={ios} fallback={fallback} size={14} color={colors.textMuted} />
      <AppText variant="callout">{text}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  iconTile: { width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  stat: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
});
