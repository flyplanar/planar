import { distanceM, type FlightStatusReport, type IncomingAircraft } from '@planar/shared';
import { useFocusEffect } from 'expo-router';
import type { TFunction } from 'i18next';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import type { FlightRow } from '@/db/flights';
import { loadIncomingAircraft } from '@/providers/aviation-weather';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { AppText, Card } from './ui';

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

  useFocusEffect(useCallback(() => {
    void refresh();
  }, [refresh]));

  if (!registration || !isNearDeparture(flight.departure_date)) return null;

  return (
    <Card style={styles.card}>
      <View style={styles.heading}>
        <AppText variant="headline" accessibilityRole="header" style={styles.flex}>{t('incoming.title')}</AppText>
        {busy ? <ActivityIndicator size="small" color={colors.accent} /> : null}
      </View>
      {blockedByProvider ? (
        <AppText variant="callout" muted>{t('incoming.flightAwareUnavailable')}</AppText>
      ) : error ? (
        <AppText variant="callout" style={{ color: colors.warning }}>{t('incoming.error')}</AppText>
      ) : aircraft ? (
        <>
          <AppText variant="headline">{registration}{aircraft.type ? ` · ${aircraft.type}` : ''}</AppText>
          {aircraft.callsign ? <AppText variant="callout" muted>{t('incoming.callsign', { callsign: aircraft.callsign })}</AppText> : null}
          {aircraft.positionAgeSeconds === null || aircraft.positionAgeSeconds > 900 ? (
            <AppText variant="callout" muted>{t('incoming.stale', { age: positionAge(aircraft.positionAgeSeconds, t) })}</AppText>
          ) : (
            <>
              <AppText variant="callout">{t('incoming.distance', { km: Math.round(distanceM({ lat: aircraft.latitude, lon: aircraft.longitude }, { lat: flight.dep_lat, lon: flight.dep_lon }) / 1000) })}</AppText>
              <AppText variant="callout" muted>
                {t('incoming.position', { lat: aircraft.latitude.toFixed(2), lon: aircraft.longitude.toFixed(2), age: positionAge(aircraft.positionAgeSeconds, t) })}
              </AppText>
              {aircraft.altitudeFt !== null ? <AppText variant="callout" muted>{t('incoming.altitude', { feet: Math.round(aircraft.altitudeFt).toLocaleString(i18n.language) })}</AppText> : null}
              {aircraft.groundSpeedKt !== null ? <AppText variant="callout" muted>{t('incoming.speed', { knots: Math.round(aircraft.groundSpeedKt) })}</AppText> : null}
            </>
          )}
        </>
      ) : !busy ? <AppText variant="callout" muted>{t('incoming.notFound')}</AppText> : null}
      <AppText variant="caption" muted>{t('incoming.attribution')}</AppText>
    </Card>
  );
}

const styles = StyleSheet.create({ card: { gap: spacing.sm }, heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm }, flex: { flex: 1 } });
