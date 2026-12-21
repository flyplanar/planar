import { STATUS_PROVIDER_INFO, type FlightStatusReport, type ProviderEndpoint } from '@planar/shared';
import type { ComponentProps } from 'react';
import { Link } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import type { FlightRow } from '@/db/flights';
import { statusColor } from '@/theme/brand';
import type { Scheme } from '@/theme/tokens';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { Glyph } from './flight/glyph';
import { roundedFace, timeTone, withAlpha } from './flight/look';
import { Tag } from './flight/tag';
import type { FlightStatusState } from './flight/use-flight-status';
import { AppText, Card } from './ui';

/** Tag tints, readable on both schemes. */
const TAG_TINT = {
  light: { terminal: '#2F63D9', gate: '#C25A00', desk: '#A3336A', belt: '#0E8A68' },
  dark: { terminal: '#7FA8FF', gate: '#FFB066', desk: '#F07FB0', belt: '#4FE3B5' },
} as const satisfies Record<Scheme, Record<string, string>>;

/** Today's status: departure and arrival times, terminals, gates and belts, refresh and source. */
export function FlightStatusCard({ flight, state }: { flight: FlightRow; state: FlightStatusState }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { report, hasKey, hasNumber, busy, note, refresh } = state;

  if (!hasNumber || hasKey === null || report === undefined) return null;

  const fetchedToday = report ? new Date(report.fetchedAt).toDateString() === new Date().toDateString() : false;
  const updated = report
    ? new Intl.DateTimeFormat(i18n.language, fetchedToday ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(
        report.fetchedAt,
      )
    : null;

  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <AppText variant="headline" accessibilityRole="header" style={styles.flex}>
          {t('status.title')}
        </AppText>
        {updated ? (
          <AppText variant="caption" muted>
            {t('status.updated', { time: updated })}
          </AppText>
        ) : null}
      </View>

      {!hasKey ? (
        <View style={[styles.keyPrompt, { backgroundColor: withAlpha(colors.accent, 0.1) }]}>
          <AppText variant="callout" muted>
            {t('status.noKey')}
          </AppText>
          <Link href="/settings/status" asChild>
            <Pressable accessibilityRole="button" hitSlop={8} style={styles.linkButton}>
              <Glyph ios="gearshape.fill" fallback="⚙" size={15} color={colors.accent} />
              <AppText variant="headline" style={{ color: colors.accent }}>
                {t('status.configure')}
              </AppText>
            </Pressable>
          </Link>
        </View>
      ) : null}

      {report ? (
        <>
          <Movement kind="departure" report={report} m={report.departure} code={flight.dep_code} delay={report.delayMinutes} />
          <View style={[styles.divider, { borderColor: colors.border }]} />
          <Movement kind="arrival" report={report} m={report.arrival} code={flight.arr_code} delay={report.arrivalDelayMinutes} />
          {report.aircraft && (report.aircraft.modelName || report.aircraft.registration) ? (
            <View style={[styles.aircraft, { backgroundColor: colors.surfaceMuted }]} accessible>
              <Glyph ios="airplane.circle.fill" fallback="✈" size={18} color={colors.textMuted} />
              <AppText variant="callout" style={styles.flex}>
                {[report.aircraft.modelName, report.aircraft.registration].filter(Boolean).join(' · ')}
              </AppText>
            </View>
          ) : null}
        </>
      ) : null}

      {note ? (
        <View style={styles.row} accessible accessibilityLiveRegion="polite">
          <Glyph ios="exclamationmark.triangle.fill" fallback="⚠" size={14} color={colors.warning} />
          <AppText variant="caption" style={[styles.flex, { color: colors.warning }]}>
            {note}
          </AppText>
        </View>
      ) : null}

      {hasKey || report ? (
        <View style={styles.footer}>
          {hasKey ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: busy, busy }}
              onPress={() => void refresh()}
              disabled={busy}
              style={({ pressed }) => [styles.refresh, { backgroundColor: withAlpha(colors.accent, pressed ? 0.22 : 0.12), opacity: busy ? 0.6 : 1 }]}
            >
              <Glyph ios="arrow.clockwise" fallback="↻" size={15} color={colors.accent} />
              <AppText variant="headline" style={{ color: colors.accent }}>
                {busy ? t('status.refreshing') : t('status.refresh')}
              </AppText>
            </Pressable>
          ) : null}
          {report ? (
            // Each report keeps the attribution of the provider it came from, even after a switch.
            <Pressable
              accessibilityRole="link"
              onPress={() => void Linking.openURL(report.attribution?.url ?? STATUS_PROVIDER_INFO[report.provider]?.url ?? STATUS_PROVIDER_INFO.aerodatabox.url)}
              hitSlop={10}
              style={styles.attribution}
            >
              <AppText variant="caption" muted style={styles.underline}>
                {t('status.attribution', { name: report.attribution?.name ?? STATUS_PROVIDER_INFO[report.provider]?.name ?? 'AeroDataBox' })}
              </AppText>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

type TagSpec = ComponentProps<typeof Tag> & { key: string };

function Movement({
  kind,
  report,
  m,
  code,
  delay,
}: {
  kind: 'departure' | 'arrival';
  report: FlightStatusReport;
  m: ProviderEndpoint;
  code: string;
  delay?: number | null;
}) {
  const { t } = useTranslation();
  const { colors, scheme } = useTheme();
  const tones = statusColor[scheme];
  const tints = TAG_TINT[scheme];
  const changed = !!m.estimatedLocal && !!m.scheduledLocal && m.estimatedLocal !== m.scheduledLocal;
  const shown = (changed ? m.estimatedLocal : (m.scheduledLocal ?? m.estimatedLocal)) ?? null;
  const tone = shown ? timeTone(report, delay) : 'unknown';
  const toneColor = tones[tone];
  const cancelled = report.status === 'cancelled';
  const label = kind === 'departure' ? t('status.departure') : t('status.arrival');

  const tags: (TagSpec | null)[] = [
    m.terminal ? { key: 'terminal', ios: 'building.2', fallback: '▦', label: t('flightSheet.tag.terminal'), value: m.terminal, tint: tints.terminal, a11y: t('status.terminal', { v: m.terminal }) } : null,
    m.gate ? { key: 'gate', ios: 'door.left.hand.open', fallback: '▯', label: t('flightSheet.tag.gate'), value: m.gate, tint: tints.gate, a11y: t('status.gate', { v: m.gate }) } : null,
    m.checkInDesk ? { key: 'desk', ios: 'person.crop.square.filled.and.at.rectangle', fallback: '▤', label: t('flightSheet.tag.desk'), value: m.checkInDesk, tint: tints.desk, a11y: t('status.desk', { v: m.checkInDesk }) } : null,
    m.baggageBelt ? { key: 'belt', ios: 'suitcase.rolling', fallback: '◫', label: t('flightSheet.tag.belt'), value: m.baggageBelt, tint: tints.belt, a11y: t('status.belt', { v: m.baggageBelt }) } : null,
  ];

  const delayText = delay ? t('status.delay', { sign: delay > 0 ? '+' : '−', min: Math.abs(delay) }) : null;
  const summary = [
    `${label} ${m.iata ?? code}`,
    shown ?? '—',
    changed ? t('flightSheet.wasTime', { time: m.scheduledLocal }) : null,
    delay ? t(delay > 0 ? 'flightSheet.late' : 'flightSheet.early', { count: Math.abs(delay) }) : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <View style={styles.movement}>
      <View style={styles.movementHead} accessible accessibilityLabel={summary}>
        <View style={[styles.badge, { backgroundColor: withAlpha(toneColor, 0.16) }]}>
          <Glyph ios={kind === 'departure' ? 'airplane.departure' : 'airplane.arrival'} fallback={kind === 'departure' ? '↗' : '↘'} size={18} color={toneColor} />
        </View>
        <View style={styles.flex}>
          <AppText variant="caption" muted style={styles.kicker}>
            {label} · {m.iata ?? code}
          </AppText>
          <View style={styles.times}>
            <AppText
              style={[styles.bigTime, { color: toneColor }, cancelled ? styles.struck : null]}
              maxFontSizeMultiplier={2}
            >
              {shown ?? '—'}
            </AppText>
            {changed ? (
              <AppText style={[styles.oldTime, { color: colors.textMuted }]} maxFontSizeMultiplier={2}>
                {m.scheduledLocal}
              </AppText>
            ) : null}
            {delayText ? (
              <View style={[styles.delayChip, { backgroundColor: toneColor }]}>
                <AppText style={[styles.delayText, { color: colors.surface }]} maxFontSizeMultiplier={2}>
                  {delayText}
                </AppText>
              </View>
            ) : null}
          </View>
        </View>
      </View>
      {tags.some(Boolean) ? (
        <View style={styles.tags}>
          {tags.map((tag) => {
            if (!tag) return null;
            const { key, ...props } = tag;
            return <Tag key={key} {...props} />;
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md, borderRadius: radius.lg, padding: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  keyPrompt: { borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  linkButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderStyle: 'dashed', marginLeft: 56 },
  movement: { gap: spacing.md },
  movementHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  badge: { width: 44, height: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  kicker: { textTransform: 'uppercase', letterSpacing: 0.6 },
  times: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: spacing.md, rowGap: 4 },
  bigTime: { fontSize: 44, lineHeight: 50, fontWeight: '800', fontFamily: roundedFace, fontVariant: ['tabular-nums'] },
  struck: { textDecorationLine: 'line-through' },
  oldTime: { fontSize: 20, lineHeight: 24, fontWeight: '600', fontFamily: roundedFace, fontVariant: ['tabular-nums'], textDecorationLine: 'line-through' },
  delayChip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'center' },
  delayText: { fontSize: 14, lineHeight: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingLeft: 56 },
  aircraft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  footer: { gap: spacing.sm },
  refresh: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, minHeight: 44, borderRadius: 999, paddingHorizontal: spacing.lg },
  attribution: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  underline: { textDecorationLine: 'underline' },
});
