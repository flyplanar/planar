import type { DecodedMetar, DecodedTaf, DecodedTafSegment, DecodedWeatherLine, WeatherLanguage } from '@planar/shared';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';
import { ROW_ICON, ROW_INSET, SheetRow } from '@/components/kit/flight-sheet';
import { AppText } from '@/components/ui';
import { spacing, type Scheme } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { Glyph } from './glyph';
import { useAirportWeather } from './use-airport-weather';

const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });

export interface WeatherBlockProps {
  station: string;
  /** "Departure", "Arrival"… shown before the station code. */
  label: string;
  language: WeatherLanguage;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  metar: DecodedMetar | null;
  rawMetar: string | null;
  taf: DecodedTaf | null;
}

/** Latest METAR and TAF of one airport, loaded on mount; the airport's ICAO code is resolved offline. */
export function AirportWeather({ ident, label }: { ident: string; label: string }) {
  const { i18n } = useTranslation();
  const language: WeatherLanguage = i18n.language.toLowerCase().startsWith('fr') ? 'fr' : 'en';
  const { state, retry } = useAirportWeather(ident, language);
  const report = state.status === 'ready' ? state.report : null;
  return (
    <WeatherBlock
      station={report?.icaoId ?? ident}
      label={label}
      language={language}
      loading={state.status === 'loading'}
      error={state.status === 'error'}
      onRetry={retry}
      metar={report?.metar?.decoded ?? null}
      rawMetar={report?.metar?.raw ?? null}
      taf={report?.taf?.decoded ?? null}
    />
  );
}

/**
 * One airport inside the weather section: a weather symbol, the current METAR as one plain
 * sentence and its raw line; decoded groups and the TAF stay folded until asked for.
 */
export function WeatherBlock({ station, label, language, loading = false, error = false, onRetry, metar, rawMetar, taf }: WeatherBlockProps) {
  const { t, i18n } = useTranslation();
  const { colors, scheme } = useTheme();
  const [open, setOpen] = useState(false);
  const code = station.trim().toUpperCase();
  const title = `${label} · ${code}`;
  const raw = rawMetar?.trim() || (metar?.lines.map((item) => item.raw).filter(Boolean).join(' ') ?? '');
  const summary = metar ? plainSummary(metar, language) : '';
  const observedAt = metar?.observedAt ? formatReportTime(metar.observedAt, i18n.language) : null;
  const icon = metarIcon(metar);

  if (loading) {
    return (
      <View style={styles.block} accessible accessibilityRole="progressbar" accessibilityLabel={`${title}. ${t('weather.loading')}`}>
        <View style={styles.icon}>
          <ActivityIndicator size="small" />
        </View>
        <View style={styles.text}>
          <AppText variant="headline">{title}</AppText>
          <AppText variant="callout" muted>
            {t('weather.loading')}
          </AppText>
        </View>
      </View>
    );
  }

  if (error) {
    return (
      <View>
        <View style={styles.block} accessible accessibilityLiveRegion="polite" accessibilityLabel={`${title}. ${t('weather.error')}`}>
          <View style={styles.icon}>
            <Glyph ios="exclamationmark.triangle.fill" fallback="⚠" size={20} color={colors.warning} weight="regular" />
          </View>
          <View style={styles.text}>
            <AppText variant="headline">{title}</AppText>
            <AppText variant="callout" style={{ color: colors.warning }}>
              {t('weather.error')}
            </AppText>
          </View>
        </View>
        {onRetry ? (
          <>
            <View style={[styles.separator, { backgroundColor: colors.border }]} />
            <SheetRow icon={{ ios: 'arrow.clockwise', fallback: '↻' }} label={t('weather.retry')} tone="accent" onPress={onRetry} />
          </>
        ) : null}
      </View>
    );
  }

  if (!metar && !taf) {
    return (
      <View style={styles.block} accessible accessibilityLabel={`${title}. ${t('weather.unavailable')}`}>
        <View style={styles.icon}>
          <Glyph ios="cloud" fallback="☁" size={20} color={colors.textMuted} weight="regular" />
        </View>
        <View style={styles.text}>
          <AppText variant="headline">{title}</AppText>
          <AppText variant="callout" muted>
            {t('weather.unavailable')}
          </AppText>
        </View>
      </View>
    );
  }

  return (
    <View>
      <View style={styles.block}>
        <View style={styles.icon}>
          <Glyph ios={icon.ios} fallback={icon.fallback} size={26} color={colors.accent} palette={weatherPalette(icon.ios, scheme)} />
        </View>
        <View style={styles.text}>
          <View
            style={styles.titleRow}
            accessible
            accessibilityLabel={[title, summary, observedAt ? t('weather.observedAt', { time: observedAt }) : null].filter(Boolean).join('. ')}
          >
            <AppText variant="headline" style={styles.flex}>
              {title}
            </AppText>
            {observedAt ? (
              <AppText variant="caption" muted>
                {observedAt}
              </AppText>
            ) : null}
          </View>
          {metar ? (
            <>
              <AppText importantForAccessibility="no-hide-descendants" accessibilityElementsHidden numberOfLines={2}>
                {summary || '—'}
              </AppText>
              {raw ? (
                <AppText variant="caption" muted selectable numberOfLines={3} style={styles.raw} accessibilityLabel={`METAR ${raw}`}>
                  {raw}
                </AppText>
              ) : null}
            </>
          ) : (
            <AppText variant="callout" muted>
              {t('weather.noReport')}
            </AppText>
          )}
        </View>
      </View>

      <View style={[styles.separator, { backgroundColor: colors.border }]} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? t('weather.hideDetails') : t('weather.details')}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        style={({ pressed }) => [styles.disclosure, { backgroundColor: pressed ? colors.surfaceMuted : 'transparent' }]}
      >
        <AppText style={[styles.flex, { color: colors.accent }]}>{t('weather.details')}</AppText>
        <Glyph ios={open ? 'chevron.down' : 'chevron.right'} fallback={open ? '⌄' : '›'} size={13} color={colors.textMuted} />
      </Pressable>

      {open ? (
        <View style={styles.details}>
          <Product title={`TAF · ${t('weather.taf')}`}>
            {taf ? (
              <>
                {taf.issuedAt || taf.validPeriod ? (
                  <AppText variant="caption" muted>
                    {[
                      taf.issuedAt ? t('weather.issuedAt', { time: formatReportTime(taf.issuedAt, i18n.language) }) : null,
                      taf.validPeriod
                        ? t('weather.validPeriod', { period: taf.segments.find((segment) => segment.rawPeriod === taf.validPeriod)?.periodText ?? taf.validPeriod })
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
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
              <AppText variant="callout" muted>
                {t('weather.noForecast')}
              </AppText>
            )}
          </Product>
          {metar ? (
            <Product title={`METAR · ${t('weather.metar')}`}>
              <WeatherLines lines={metar.lines} />
            </Product>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

type WeatherIcon = {
  ios: 'cloud.sun.fill' | 'cloud.fill' | 'cloud.rain.fill' | 'cloud.snow.fill' | 'cloud.fog.fill' | 'cloud.bolt.rain.fill' | 'sun.max.fill';
  fallback: string;
};

/** The system's multicolour symbols draw white clouds, which vanish on a light card. */
const WEATHER = {
  light: { cloud: '#76859F', sun: '#E07B00', rain: '#0A6FE0', snow: '#2E8FC7', bolt: '#D08700', fog: '#76859F' },
  dark: { cloud: '#E4EAF5', sun: '#FFC53D', rain: '#5BB6FF', snow: '#A9DDFF', bolt: '#FFD75E', fog: '#93A0B5' },
} as const;

/** Colours in the order of each symbol's layers. */
function weatherPalette(symbol: WeatherIcon['ios'], scheme: Scheme): string[] {
  const c = WEATHER[scheme];
  switch (symbol) {
    case 'sun.max.fill':
      return [c.sun];
    case 'cloud.sun.fill':
      return [c.cloud, c.sun];
    case 'cloud.rain.fill':
      return [c.cloud, c.rain];
    case 'cloud.snow.fill':
      return [c.cloud, c.snow];
    case 'cloud.fog.fill':
      return [c.cloud, c.fog];
    case 'cloud.bolt.rain.fill':
      return [c.cloud, c.bolt, c.rain];
    case 'cloud.fill':
      return [c.cloud];
  }
}

function metarIcon(metar: DecodedMetar | null): WeatherIcon {
  const weather = metar?.lines.filter((item) => item.kind === 'weather').map((item) => item.raw.toUpperCase()).join(' ') ?? '';
  const clouds = metar?.lines.filter((item) => item.kind === 'clouds' || item.kind === 'visibility').map((item) => item.raw.toUpperCase()).join(' ') ?? '';
  if (/TS/.test(weather)) return { ios: 'cloud.bolt.rain.fill', fallback: '⚡' };
  if (/SN|SG|PL|GR|GS|IC/.test(weather)) return { ios: 'cloud.snow.fill', fallback: '❄' };
  if (/RA|DZ|SH|FZ/.test(weather)) return { ios: 'cloud.rain.fill', fallback: '☂' };
  if (/FG|BR/.test(weather)) return { ios: 'cloud.fog.fill', fallback: '≋' };
  if (/SKC|CLR|NSC|NCD|CAVOK/.test(clouds)) return { ios: 'sun.max.fill', fallback: '☀' };
  if (/OVC|BKN|VV/.test(clouds)) return { ios: 'cloud.fill', fallback: '☁' };
  return { ios: 'cloud.sun.fill', fallback: '☁' };
}

const capitalise = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

/** One plain sentence from a decoded METAR: temperature, sky or weather, then wind. */
export function plainSummary(metar: DecodedMetar, language: WeatherLanguage): string {
  const parts: string[] = [];
  const temp = metar.lines.find((item) => item.kind === 'temperature')?.raw.match(/^(M?)(\d{1,2})\//);
  if (temp) {
    const value = Number(temp[2]);
    parts.push(`${temp[1] && value ? '−' : ''}${value}${language === 'fr' ? ' ' : ''}°C`);
  }
  const weather = metar.lines.find((item) => item.kind === 'weather' && !/^(NOSIG|BECMG|TEMPO|RE)/.test(item.raw.toUpperCase()));
  const cavok = metar.lines.find((item) => item.kind === 'visibility' && /CAVOK/.test(item.raw.toUpperCase()));
  const clouds = metar.lines.filter((item) => item.kind === 'clouds');
  const sky = weather ?? cavok ?? clouds.find((item) => /^(BKN|OVC|VV)/.test(item.raw.toUpperCase())) ?? clouds[0];
  if (sky) parts.push(capitalise(sky.text));
  const wind = metar.lines.find((item) => item.kind === 'wind');
  if (wind) parts.push(wind.text);
  return parts.join(' · ');
}

function Product({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.product}>
      <AppText variant="caption" muted accessibilityRole="header" style={styles.productTitle}>
        {title}
      </AppText>
      {children}
    </View>
  );
}

function WeatherLines({ lines }: { lines: DecodedWeatherLine[] }) {
  if (!lines.length) {
    return (
      <AppText variant="callout" muted>
        —
      </AppText>
    );
  }
  return (
    <View style={styles.lines}>
      {lines.map((item, index) => (
        <View key={`${item.kind}-${item.raw}-${index}`} accessible accessibilityLabel={`${item.text}. ${item.raw}`} style={styles.line}>
          <AppText variant="callout" style={styles.flex}>
            {capitalise(item.text)}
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
    <View style={[styles.segment, { borderLeftColor: colors.border }]}>
      <AppText variant="callout" style={styles.segmentTitle} numberOfLines={2}>
        {capitalise(heading)}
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
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }).format(at);
  if (day === now.getUTCDate()) return `${time} UTC`;
  return `${new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(at)} · ${time} UTC`;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  block: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  icon: { width: ROW_ICON, minHeight: 24, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  raw: { fontFamily: MONO, fontWeight: '400', letterSpacing: 0 },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: ROW_INSET },
  disclosure: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, paddingLeft: ROW_INSET, paddingRight: spacing.lg },
  details: { gap: spacing.lg, paddingLeft: ROW_INSET, paddingRight: spacing.lg, paddingBottom: spacing.lg },
  product: { gap: spacing.sm },
  productTitle: { textTransform: 'uppercase', letterSpacing: 0.4 },
  lines: { gap: spacing.xs },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.md },
  segment: { gap: spacing.xs, paddingLeft: spacing.md, borderLeftWidth: 2 },
  segmentTitle: { fontWeight: '600' },
});
