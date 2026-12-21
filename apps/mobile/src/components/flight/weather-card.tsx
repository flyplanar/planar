import type { AirportWeather } from '@planar/shared';
import { decodeWeatherReport } from '@planar/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import type { FlightRow } from '@/db/flights';
import { loadAirportWeather } from '@/providers/aviation-weather';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { AppText, Card } from '../ui';

function localizedDate(time: number | null, locale: string): string | null {
  if (time === null) return null;
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC', timeZoneName: 'short' }).format(time);
}

function AirportForecast({ weather, locale, airportName }: { weather: AirportWeather; locale: string; airportName: string }) {
  const { t } = useTranslation();
  const language = locale.startsWith('fr') ? 'fr' : 'en';
  const metar = weather.metar ? decodeWeatherReport(weather.metar, language) : [];
  const taf = weather.taf ? decodeWeatherReport(weather.taf, language) : [];
  const observedAt = localizedDate(weather.metarObservedAt, locale);
  return (
    <View style={styles.airport}>
      <AppText variant="headline">{weather.airport} · {airportName}</AppText>
      <AppText variant="caption" muted>
        {observedAt ? t('weather.observedAt', { time: observedAt }) : t('weather.observation')}
      </AppText>
      <AppText variant="callout" style={styles.reportTitle}>{t('weather.metar')}</AppText>
      <AppText variant="callout" muted>{metar.length ? metar.join(' · ') : t('weather.noReport')}</AppText>
      <AppText variant="callout" style={styles.reportTitle}>{t('weather.taf')}</AppText>
      <AppText variant="callout" muted>{taf.length ? taf.join(' · ') : t('weather.noForecast')}</AppText>
    </View>
  );
}

export function FlightWeatherCard({ flight }: { flight: FlightRow }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [weather, setWeather] = useState<AirportWeather[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(async () => {
    setBusy(true);
    setFailed(false);
    try {
      setWeather(await loadAirportWeather([flight.dep_ident, flight.arr_ident]));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, [flight.dep_ident, flight.arr_ident]);

  useFocusEffect(useCallback(() => {
    void refresh();
  }, [refresh]));

  return (
    <Card style={styles.card}>
      <View style={styles.heading}>
        <AppText variant="headline" accessibilityRole="header" style={styles.flex}>{t('weather.title')}</AppText>
        {busy ? <ActivityIndicator size="small" color={colors.accent} /> : null}
      </View>
      {failed ? <AppText variant="callout" style={{ color: colors.warning }}>{t('weather.error')}</AppText> : null}
      {weather?.map((row) => (
        <AirportForecast key={row.airport} weather={row} locale={i18n.language} airportName={row.airport === flight.dep_ident ? flight.dep_name : flight.arr_name} />
      ))}
      <AppText variant="caption" muted>{t('weather.disclaimer')}</AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  airport: { gap: spacing.xs, paddingVertical: spacing.xs },
  reportTitle: { marginTop: spacing.xs },
});
