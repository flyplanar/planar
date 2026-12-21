import type { DecodedMetar, DecodedTaf, DecodedTafSegment, WeatherLanguage } from '@planar/shared';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Glyph } from '@/components/flights/glyph';
import { AppText, Card } from '@/components/ui';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

export interface WeatherCardProps {
  station: string;
  title?: string;
  language: WeatherLanguage;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  metar: DecodedMetar | null;
  taf: DecodedTaf | null;
}

const COPY = {
  en: {
    title: 'Airport weather',
    loading: 'Loading reports…',
    error: 'Could not load weather reports. Check your connection and try again later.',
    retry: 'Retry',
    unavailable: 'No current weather reports for this airport.',
    metarUnavailable: 'No current METAR',
    tafUnavailable: 'No current TAF',
    metarInWords: 'METAR in plain English',
    details: 'Forecast and details',
    hideDetails: 'Hide forecast and details',
    observed: 'Observed',
    issued: 'Issued',
    valid: 'Valid',
    prevailing: 'Prevailing conditions',
    more: 'More conditions',
  },
  fr: {
    title: 'Météo de l’aéroport',
    loading: 'Chargement des bulletins…',
    error: 'Impossible de charger les bulletins météo. Vérifie ta connexion et réessaie plus tard.',
    retry: 'Réessayer',
    unavailable: 'Aucun bulletin météo récent pour cet aéroport.',
    metarUnavailable: 'Pas de METAR récent',
    tafUnavailable: 'Pas de TAF récent',
    metarInWords: 'METAR en français',
    details: 'Prévisions et détails',
    hideDetails: 'Masquer les prévisions et détails',
    observed: 'Observé',
    issued: 'Émis',
    valid: 'Valide',
    prevailing: 'Conditions prévues',
    more: 'Autres conditions',
  },
} as const;

/** Compact, accessible presentation for the decoded airport METAR and TAF. */
export function WeatherCard({ station, title, language, loading = false, error = false, onRetry, metar, taf }: WeatherCardProps) {
  const { colors } = useTheme();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const copy = COPY[language];
  const accessibilityLanguage = language === 'fr' ? 'fr-FR' : 'en-US';
  const compactLines = metar?.lines.filter((item) => ['wind', 'visibility', 'weather', 'clouds'].includes(item.kind)).slice(0, 4) ?? [];
  const summary = compactLines.map((item) => item.text).join(' · ');
  const raw = metar?.lines.map((item) => item.raw).filter(Boolean).join(' ') ?? '';
  const icon = metarIcon(metar);

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <AppText variant="headline" accessibilityRole="header" accessibilityLanguage={accessibilityLanguage}>
          {title ?? copy.title}
        </AppText>
        <AppText variant="caption" muted style={styles.station}>
          {station.trim().toUpperCase()}
        </AppText>
      </View>

      {loading ? (
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={copy.loading}
          accessibilityLanguage={accessibilityLanguage}
          style={styles.loading}
        >
          <ActivityIndicator size="small" color={colors.accent} />
          <AppText muted>{copy.loading}</AppText>
        </View>
      ) : error ? (
        <View style={styles.errorBlock}>
          <AppText muted accessibilityLanguage={accessibilityLanguage}>
            {copy.error}
          </AppText>
          {onRetry ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copy.retry}
              accessibilityLanguage={accessibilityLanguage}
              onPress={onRetry}
              hitSlop={8}
              style={({ pressed }) => [styles.retry, { opacity: pressed ? 0.65 : 1 }]}
            >
              <AppText variant="caption" style={{ color: colors.accent, fontWeight: '700' }} accessibilityLanguage={accessibilityLanguage}>
                {copy.retry}
              </AppText>
            </Pressable>
          ) : null}
        </View>
      ) : !metar && !taf ? (
        <AppText muted accessibilityLanguage={accessibilityLanguage}>
          {copy.unavailable}
        </AppText>
      ) : (
        <>
          {metar ? (
            <View style={styles.current}>
              <Glyph ios={icon.ios} fallback={icon.fallback} size={20} color={colors.accent} />
              <View style={styles.currentText}>
                <AppText variant="caption" muted accessibilityLanguage={accessibilityLanguage}>
                  {copy.metarInWords}
                </AppText>
                <AppText variant="callout" numberOfLines={3} accessibilityLanguage={accessibilityLanguage}>
                  {summary || '—'}
                </AppText>
                <AppText variant="caption" muted numberOfLines={2} style={styles.raw}>
                  {`METAR (${raw || '—'})`}
                </AppText>
                {metar.observedAt ? (
                  <AppText variant="caption" muted accessibilityLanguage={accessibilityLanguage}>
                    {`${copy.observed} · ${formatReportTime(metar.observedAt, language)}`}
                  </AppText>
                ) : null}
              </View>
            </View>
          ) : (
            <AppText muted accessibilityLanguage={accessibilityLanguage}>
              {copy.metarUnavailable}
            </AppText>
          )}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={detailsOpen ? copy.hideDetails : copy.details}
            accessibilityState={{ expanded: detailsOpen }}
            accessibilityLanguage={accessibilityLanguage}
            onPress={() => setDetailsOpen((open) => !open)}
            style={({ pressed }) => [styles.accordionButton, { borderTopColor: colors.border, opacity: pressed ? 0.65 : 1 }]}
          >
            <AppText variant="callout" style={{ color: colors.accent, fontWeight: '600' }} accessibilityLanguage={accessibilityLanguage}>
              {detailsOpen ? copy.hideDetails : copy.details}
            </AppText>
            <Glyph ios={detailsOpen ? 'chevron.up' : 'chevron.down'} fallback={detailsOpen ? '⌃' : '⌄'} size={15} color={colors.accent} />
          </Pressable>

          {detailsOpen ? (
            <View style={styles.products}>
              <ProductSection title="METAR" accessibilityLanguage={accessibilityLanguage}>
                {metar ? <WeatherLines lines={metar.lines} accessibilityLanguage={accessibilityLanguage} /> : <AppText variant="caption" muted>{copy.metarUnavailable}</AppText>}
              </ProductSection>
              <ProductSection title="TAF" accessibilityLanguage={accessibilityLanguage}>
                {taf ? (
                  <>
                    {taf.issuedAt ? (
                      <AppText variant="caption" muted>
                        {`${copy.issued} · ${formatReportTime(taf.issuedAt, language)}`}
                      </AppText>
                    ) : null}
                    {taf.validPeriod ? (
                      <AppText variant="caption" muted>
                        {`${copy.valid} · ${formatPeriod(taf.validPeriod, taf.segments, language)}`}
                      </AppText>
                    ) : null}
                    {taf.segments.map((segment, index) => (
                      <TafSegment
                        key={`${segment.rawPeriod ?? 'group'}-${segment.modifiers.join('-')}-${index}`}
                        segment={segment}
                        fallbackTitle={index === 0 ? copy.prevailing : `${copy.more} ${index}`}
                        accessibilityLanguage={accessibilityLanguage}
                      />
                    ))}
                  </>
                ) : (
                  <AppText variant="caption" muted accessibilityLanguage={accessibilityLanguage}>
                    {copy.tafUnavailable}
                  </AppText>
                )}
              </ProductSection>
            </View>
          ) : null}
        </>
      )}
    </Card>
  );
}

function metarIcon(metar: DecodedMetar | null): { ios: 'cloud.sun.fill' | 'cloud.rain.fill' | 'cloud.snow.fill' | 'cloud.fog.fill' | 'sun.max.fill'; fallback: string } {
  const weather = metar?.lines.filter((item) => item.kind === 'weather').map((item) => item.raw.toUpperCase()).join(' ') ?? '';
  const clouds = metar?.lines.filter((item) => item.kind === 'clouds').map((item) => item.raw.toUpperCase()).join(' ') ?? '';
  if (/SN|SG|PL|GR|GS|IC/.test(weather)) return { ios: 'cloud.snow.fill', fallback: '❄' };
  if (/RA|DZ|SH|TS|FZ/.test(weather)) return { ios: 'cloud.rain.fill', fallback: '☂' };
  if (/FG|BR/.test(weather)) return { ios: 'cloud.fog.fill', fallback: '≋' };
  if (/SKC|CLR|NSC|NCD/.test(clouds)) return { ios: 'sun.max.fill', fallback: '☀' };
  return { ios: 'cloud.sun.fill', fallback: '☁' };
}

function ProductSection({
  title,
  accessibilityLanguage,
  children,
}: {
  title: string;
  accessibilityLanguage: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <AppText variant="caption" accessibilityRole="header" accessibilityLanguage={accessibilityLanguage} style={styles.productTitle}>
        {title}
      </AppText>
      {children}
    </View>
  );
}

function WeatherLines({ lines, accessibilityLanguage }: { lines: DecodedMetar['lines']; accessibilityLanguage: string }) {
  return (
    <View style={styles.lines}>
      {lines.length ? (
        lines.map((item, index) => (
          <View
            key={`${item.kind}-${item.raw}-${index}`}
            accessible
            accessibilityLabel={`${item.text}. ${item.raw}`}
            accessibilityLanguage={accessibilityLanguage}
            style={styles.line}
          >
            <AppText variant="caption" numberOfLines={2}>
              {item.text}
            </AppText>
            <AppText variant="caption" muted numberOfLines={1} style={styles.raw}>
              {item.raw}
            </AppText>
          </View>
        ))
      ) : (
        <AppText variant="caption" muted accessibilityLanguage={accessibilityLanguage}>
          —
        </AppText>
      )}
    </View>
  );
}

function TafSegment({
  segment,
  fallbackTitle,
  accessibilityLanguage,
}: {
  segment: DecodedTafSegment;
  fallbackTitle: string;
  accessibilityLanguage: string;
}) {
  const heading = [segment.modifierText, segment.periodText].filter(Boolean).join(' · ') || fallbackTitle;
  return (
    <View style={styles.tafSegment}>
      <AppText variant="caption" accessibilityLanguage={accessibilityLanguage} style={styles.segmentTitle} numberOfLines={2}>
        {heading}
      </AppText>
      {segment.rawPeriod || segment.modifiers.length ? (
        <AppText variant="caption" muted numberOfLines={1} style={styles.raw}>
          {[...segment.modifiers, segment.rawPeriod].filter(Boolean).join(' ')}
        </AppText>
      ) : null}
      <WeatherLines lines={segment.conditions} accessibilityLanguage={accessibilityLanguage} />
    </View>
  );
}

function formatReportTime(raw: string, language: WeatherLanguage): string {
  const match = raw.match(/^(\d{2})(\d{2})(\d{2})Z$/);
  if (!match) return raw;
  return language === 'fr'
    ? `jour ${match[1]} · ${match[2]}:${match[3]} UTC`
    : `day ${match[1]} · ${match[2]}:${match[3]} UTC`;
}

function formatPeriod(raw: string, segments: readonly DecodedTafSegment[], language: WeatherLanguage): string {
  const decoded = segments.find((segment) => segment.rawPeriod === raw)?.periodText;
  if (decoded) return decoded;
  const match = raw.match(/^(\d{2})(\d{2})\/(\d{2})(\d{2})$/);
  if (!match) return raw;
  return language === 'fr'
    ? `du jour ${match[1]} à ${match[2]}:00 UTC au jour ${match[3]} à ${match[4]}:00 UTC`
    : `from day ${match[1]} at ${match[2]}:00 UTC to day ${match[3]} at ${match[4]}:00 UTC`;
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.md },
  station: { fontVariant: ['tabular-nums'], fontWeight: '700' },
  loading: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  errorBlock: { gap: spacing.xs, alignItems: 'flex-start' },
  retry: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.xs },
  current: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  currentText: { flex: 1, minWidth: 0, gap: spacing.xs },
  accordionButton: { minHeight: 44, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  products: { gap: spacing.lg },
  section: { gap: spacing.xs },
  productTitle: { fontWeight: '700' },
  lines: { gap: spacing.xs },
  line: { gap: 1 },
  raw: { fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
  tafSegment: { gap: spacing.xs, paddingLeft: spacing.md, borderLeftWidth: 2, borderLeftColor: '#7FA8FF' },
  segmentTitle: { fontWeight: '600' },
});
