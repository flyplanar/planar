import type { DecodedMetar, DecodedTaf, DecodedTafSegment, WeatherLanguage } from '@planar/shared';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { AppText, Card } from '@/components/ui';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { Glyph } from './glyph';
import { withAlpha } from './look';
import { useAirportWeather } from './use-airport-weather';

export interface WeatherCardProps {
  station: string;
  title?: string;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  metar: DecodedMetar | null;
  taf: DecodedTaf | null;
}

/** Decoded METAR and TAF of one airport, loaded on mount; the airport's ICAO code is resolved offline. */
export function AirportWeatherCard({ ident, title }: { ident: string; title?: string }) {
  const { i18n } = useTranslation();
  const language: WeatherLanguage = i18n.language.toLowerCase().startsWith('fr') ? 'fr' : 'en';
  const { state, retry } = useAirportWeather(ident, language);
  const report = state.status === 'ready' ? state.report : null;
  return (
    <WeatherCard
      station={report?.icaoId ?? ident}
      title={title}
      loading={state.status === 'loading'}
      error={state.status === 'error'}
      onRetry={retry}
      metar={report?.metar?.decoded ?? null}
      taf={report?.taf?.decoded ?? null}
    />
  );
}

/** Compact, accessible presentation of a decoded METAR, with the TAF and every raw group in an accordion. */
export function WeatherCard({ station, title, loading = false, error = false, onRetry, metar, taf }: WeatherCardProps) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const compactLines = metar?.lines.filter((item) => ['wind', 'visibility', 'weather', 'clouds'].includes(item.kind)).slice(0, 4) ?? [];
  const summary = compactLines.map((item) => item.text).join(' · ');
  const raw = metar?.lines.map((item) => item.raw).filter(Boolean).join(' ') ?? '';
  const icon = metarIcon(metar);
  const observedAt = metar?.observedAt ? formatReportTime(metar.observedAt, i18n.language) : null;

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <AppText variant="headline" accessibilityRole="header" style={styles.flex}>
          {title ?? t('weather.title')}
        </AppText>
        <View style={[styles.stationBadge, { backgroundColor: withAlpha(colors.accent, 0.12) }]}>
          <AppText variant="caption" style={[styles.station, { color: colors.accent }]}>
            {station.trim().toUpperCase()}
          </AppText>
        </View>
      </View>

      {loading ? (
        <View accessible accessibilityRole="progressbar" accessibilityLabel={t('weather.loading')} style={styles.loading}>
          <ActivityIndicator size="small" color={colors.accent} />
          <AppText muted>{t('weather.loading')}</AppText>
        </View>
      ) : error ? (
        <View style={styles.errorBlock} accessibilityLiveRegion="polite">
          <View style={styles.row}>
            <Glyph ios="exclamationmark.triangle.fill" fallback="⚠" size={14} color={colors.warning} />
            <AppText variant="callout" style={[styles.flex, { color: colors.warning }]}>
              {t('weather.error')}
            </AppText>
          </View>
          {onRetry ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('weather.retry')}
              onPress={onRetry}
              hitSlop={8}
              style={({ pressed }) => [styles.retry, { backgroundColor: withAlpha(colors.accent, pressed ? 0.22 : 0.12) }]}
            >
              <Glyph ios="arrow.clockwise" fallback="↻" size={15} color={colors.accent} />
              <AppText variant="callout" style={[styles.strong, { color: colors.accent }]}>
                {t('weather.retry')}
              </AppText>
            </Pressable>
          ) : null}
        </View>
      ) : !metar && !taf ? (
        <AppText muted>{t('weather.unavailable')}</AppText>
      ) : (
        <>
          {metar ? (
            <View style={styles.current}>
              <View style={[styles.iconTile, { backgroundColor: withAlpha(colors.accent, 0.12) }]}>
                <Glyph ios={icon.ios} fallback={icon.fallback} size={22} color={colors.accent} />
              </View>
              <View style={styles.currentText}>
                <AppText variant="callout" numberOfLines={3}>
                  {summary || '—'}
                </AppText>
                {observedAt ? (
                  <AppText variant="caption" muted>
                    {t('weather.observedAt', { time: observedAt })}
                  </AppText>
                ) : null}
              </View>
            </View>
          ) : (
            <AppText muted>{t('weather.noReport')}</AppText>
          )}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={detailsOpen ? t('weather.hideDetails') : t('weather.details')}
            accessibilityState={{ expanded: detailsOpen }}
            onPress={() => setDetailsOpen((open) => !open)}
            style={({ pressed }) => [styles.accordionButton, { borderTopColor: colors.border, opacity: pressed ? 0.65 : 1 }]}
          >
            <AppText variant="callout" style={[styles.strong, { color: colors.accent }]}>
              {detailsOpen ? t('weather.hideDetails') : t('weather.details')}
            </AppText>
            <Glyph ios={detailsOpen ? 'chevron.up' : 'chevron.down'} fallback={detailsOpen ? '⌃' : '⌄'} size={15} color={colors.accent} />
          </Pressable>

          {detailsOpen ? (
            <View style={styles.products}>
              <ProductSection title={`METAR · ${t('weather.metar')}`}>
                {metar ? (
                  <>
                    <AppText variant="caption" muted style={styles.raw} selectable>
                      {raw || '—'}
                    </AppText>
                    <WeatherLines lines={metar.lines} />
                  </>
                ) : (
                  <AppText variant="caption" muted>
                    {t('weather.noReport')}
                  </AppText>
                )}
              </ProductSection>
              <ProductSection title={`TAF · ${t('weather.taf')}`}>
                {taf ? (
                  <>
                    {taf.issuedAt ? (
                      <AppText variant="caption" muted>
                        {t('weather.issuedAt', { time: formatReportTime(taf.issuedAt, i18n.language) })}
                      </AppText>
                    ) : null}
                    {taf.validPeriod ? (
                      <AppText variant="caption" muted>
                        {t('weather.validPeriod', { period: taf.segments.find((segment) => segment.rawPeriod === taf.validPeriod)?.periodText ?? taf.validPeriod })}
                      </AppText>
                    ) : null}
                    {taf.segments.map((segment, index) => (
                      <TafSegment
                        key={`${segment.rawPeriod ?? 'group'}-${segment.modifiers.join('-')}-${index}`}
                        segment={segment}
                        fallbackTitle={index === 0 ? t('weather.prevailing') : t('weather.moreConditions', { index })}
                      />
                    ))}
                  </>
                ) : (
                  <AppText variant="caption" muted>
                    {t('weather.noForecast')}
                  </AppText>
                )}
              </ProductSection>
              <AppText variant="caption" muted>
                {t('weather.disclaimer')}
              </AppText>
            </View>
          ) : null}
        </>
      )}
    </Card>
  );
}

type WeatherIcon = { ios: 'cloud.sun.fill' | 'cloud.rain.fill' | 'cloud.snow.fill' | 'cloud.fog.fill' | 'cloud.bolt.rain.fill' | 'sun.max.fill'; fallback: string };

function metarIcon(metar: DecodedMetar | null): WeatherIcon {
  const weather = metar?.lines.filter((item) => item.kind === 'weather').map((item) => item.raw.toUpperCase()).join(' ') ?? '';
  const clouds = metar?.lines.filter((item) => item.kind === 'clouds' || item.kind === 'visibility').map((item) => item.raw.toUpperCase()).join(' ') ?? '';
  if (/TS/.test(weather)) return { ios: 'cloud.bolt.rain.fill', fallback: '⚡' };
  if (/SN|SG|PL|GR|GS|IC/.test(weather)) return { ios: 'cloud.snow.fill', fallback: '❄' };
  if (/RA|DZ|SH|FZ/.test(weather)) return { ios: 'cloud.rain.fill', fallback: '☂' };
  if (/FG|BR/.test(weather)) return { ios: 'cloud.fog.fill', fallback: '≋' };
  if (/SKC|CLR|NSC|NCD|CAVOK/.test(clouds)) return { ios: 'sun.max.fill', fallback: '☀' };
  return { ios: 'cloud.sun.fill', fallback: '☁' };
}

function ProductSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <AppText variant="caption" accessibilityRole="header" style={styles.productTitle}>
        {title}
      </AppText>
      {children}
    </View>
  );
}

function WeatherLines({ lines }: { lines: DecodedMetar['lines'] }) {
  if (!lines.length) {
    return (
      <AppText variant="caption" muted>
        —
      </AppText>
    );
  }
  return (
    <View style={styles.lines}>
      {lines.map((item, index) => (
        <View key={`${item.kind}-${item.raw}-${index}`} accessible accessibilityLabel={`${item.text}. ${item.raw}`} style={styles.line}>
          <AppText variant="caption" style={styles.flex}>
            {item.text}
          </AppText>
          <AppText variant="caption" muted numberOfLines={1} style={styles.raw}>
            {item.raw}
          </AppText>
        </View>
      ))}
    </View>
  );
}

function TafSegment({ segment, fallbackTitle }: { segment: DecodedTafSegment; fallbackTitle: string }) {
  const { colors } = useTheme();
  const heading = [segment.modifierText, segment.periodText].filter(Boolean).join(' · ') || fallbackTitle;
  return (
    <View style={[styles.tafSegment, { borderLeftColor: withAlpha(colors.accent, 0.55) }]}>
      <AppText variant="caption" style={styles.segmentTitle} numberOfLines={2}>
        {heading}
      </AppText>
      <WeatherLines lines={segment.conditions} />
    </View>
  );
}

/**
 * A report gives a DDHHMMZ stamp without month or year: it is the latest such day, so a day ahead
 * of today belongs to the previous month. Shown in UTC, the time base of every aviation report.
 */
function formatReportTime(raw: string, locale: string): string {
  const match = raw.match(/^(\d{2})(\d{2})(\d{2})Z$/);
  if (!match) return raw;
  const now = new Date();
  const day = Number(match[1]);
  const month = day > now.getUTCDate() + 1 ? now.getUTCMonth() - 1 : now.getUTCMonth();
  const at = Date.UTC(now.getUTCFullYear(), month, day, Number(match[2]), Number(match[3]));
  if (!Number.isFinite(at)) return raw;
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC', timeZoneName: 'short' }).format(at);
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  strong: { fontWeight: '600' },
  stationBadge: { borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  station: { fontVariant: ['tabular-nums'], fontWeight: '700', letterSpacing: 0.4 },
  loading: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  errorBlock: { gap: spacing.sm, alignItems: 'flex-start' },
  retry: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderRadius: radius.pill, paddingHorizontal: spacing.md },
  current: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  iconTile: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  currentText: { flex: 1, minWidth: 0, gap: spacing.xs },
  accordionButton: {
    minHeight: 44,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  products: { gap: spacing.lg },
  section: { gap: spacing.sm },
  productTitle: { fontWeight: '700' },
  lines: { gap: spacing.xs },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.md },
  raw: { fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
  tafSegment: { gap: spacing.xs, paddingLeft: spacing.md, borderLeftWidth: 2 },
  segmentTitle: { fontWeight: '600' },
});
