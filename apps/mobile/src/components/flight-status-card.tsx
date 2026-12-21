import { ProviderError, STATUS_PROVIDER_INFO, type FlightStatusReport, type ProviderEndpoint } from '@planar/shared';
import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import type { FlightRow } from '@/db/flights';
import { getFlightStatus } from '@/db/flight-status';
import { getStatusKey, mayAutoRefresh, NoKeyError, refreshFlightStatus } from '@/providers/flight-status';
import { useSettings } from '@/settings/store';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { AppText, Card } from './ui';

function daysFromToday(date: string): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const today = new Date();
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 86_400_000);
}

export function FlightStatusCard({ flight }: { flight: FlightRow }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [report, setReport] = useState<FlightStatusReport | null | undefined>(undefined);
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const hasNumber = !!flight.carrier && !!flight.number;
  const provider = useSettings((s) => s.statusProvider);
  const name = STATUS_PROVIDER_INFO[provider].name;

  const refresh = useCallback(async () => {
    setBusy(true);
    setNote(null);
    try {
      const r = await refreshFlightStatus(flight);
      if (r) setReport(r);
      else setNote(t('status.notFound', { name }));
    } catch (e) {
      if (e instanceof NoKeyError) setHasKey(false);
      else if (e instanceof ProviderError && e.kind === 'auth') setNote(t('status.badKey', { name }));
      else if (e instanceof ProviderError && e.kind === 'quota') setNote(t('status.quota', { name }));
      else setNote(t('status.error', { message: e instanceof Error ? e.message : String(e) }));
    } finally {
      setBusy(false);
    }
  }, [flight, name, t]);

  // Re-read on focus: the key may have been added, changed or removed in Settings meanwhile.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void (async () => {
        const [stored, key] = await Promise.all([getFlightStatus(flight.id), getStatusKey(provider).catch(() => null)]);
        if (!active) return;
        setReport(stored);
        setHasKey(!!key);
        if (!key) setNote(null);
        const near = Math.abs(daysFromToday(flight.departure_date)) <= 1;
        if (key && hasNumber && near && mayAutoRefresh(flight.id, stored?.fetchedAt ?? null)) void refresh();
      })();
      return () => {
        active = false;
      };
    }, [flight.id, flight.departure_date, hasNumber, provider, refresh]),
  );

  if (!hasNumber || hasKey === null || report === undefined) return null;

  const fetchedToday = report ? new Date(report.fetchedAt).toDateString() === new Date().toDateString() : false;
  const updated = report
    ? new Intl.DateTimeFormat(i18n.language, fetchedToday ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(
        report.fetchedAt,
      )
    : null;
  const tone =
    report?.status === 'cancelled' || report?.status === 'diverted'
      ? colors.danger
      : report?.mayBeCancelled || report?.status === 'delayed' || (report?.delayMinutes ?? 0) >= 15
        ? colors.warning
        : colors.success;
  const chip = report ? (report.mayBeCancelled ? t('status.mayBeCancelled') : t(`status.values.${report.status}`)) : null;

  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <AppText variant="headline" accessibilityRole="header" style={styles.flex}>
          {t('status.title')}
        </AppText>
        {report ? (
          <View style={[styles.chip, { backgroundColor: tone }]}>
            <AppText variant="caption" style={{ color: colors.accentText }}>
              {chip}
            </AppText>
          </View>
        ) : null}
      </View>

      {!hasKey ? (
        <>
          <AppText variant="callout" muted>
            {t('status.noKey')}
          </AppText>
          <Link href="/settings/status" asChild>
            <Pressable accessibilityRole="button" hitSlop={8}>
              <AppText style={{ color: colors.accent }}>{t('status.configure')}</AppText>
            </Pressable>
          </Link>
        </>
      ) : null}

      {report ? (
        <>
          <Movement label={t('status.departure')} m={report.departure} delay={report.delayMinutes} />
          <Movement label={t('status.arrival')} m={report.arrival} delay={report.arrivalDelayMinutes} />
          {report.aircraft ? (
            <AppText variant="callout" muted>
              {[report.aircraft.modelName, report.aircraft.registration].filter(Boolean).join(' · ')}
            </AppText>
          ) : null}
        </>
      ) : null}

      {note ? (
        <AppText variant="caption" style={{ color: colors.warning }} accessibilityLiveRegion="polite">
          {note}
        </AppText>
      ) : null}

      {hasKey ? (
        <View style={styles.row}>
          <Pressable accessibilityRole="button" onPress={() => void refresh()} disabled={busy} hitSlop={8} style={styles.flex}>
            <AppText style={{ color: colors.accent }}>{busy ? t('status.refreshing') : t('status.refresh')}</AppText>
          </Pressable>
          {updated ? (
            <AppText variant="caption" muted>
              {t('status.updated', { time: updated })}
            </AppText>
          ) : null}
        </View>
      ) : null}
      {report ? (
        // Each report keeps the attribution of the provider it came from, even after a switch.
        <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(STATUS_PROVIDER_INFO[report.provider]?.url ?? STATUS_PROVIDER_INFO.aerodatabox.url)} hitSlop={6}>
          <AppText variant="caption" muted>
            {t('status.attribution', { name: STATUS_PROVIDER_INFO[report.provider]?.name ?? 'AeroDataBox' })}
          </AppText>
        </Pressable>
      ) : null}
    </Card>
  );
}

function Movement({ label, m, delay }: { label: string; m: ProviderEndpoint; delay?: number | null }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const changed = m.estimatedLocal && m.scheduledLocal && m.estimatedLocal !== m.scheduledLocal;
  const details = [
    m.terminal ? t('status.terminal', { v: m.terminal }) : null,
    m.gate ? t('status.gate', { v: m.gate }) : null,
    m.checkInDesk ? t('status.desk', { v: m.checkInDesk }) : null,
    m.baggageBelt ? t('status.belt', { v: m.baggageBelt }) : null,
  ].filter(Boolean);
  return (
    <View style={styles.movement} accessible>
      <AppText variant="caption" muted>
        {label} · {m.iata ?? m.airport}
      </AppText>
      <View style={styles.times}>
        <AppText variant="readout" style={changed ? { textDecorationLine: 'line-through', opacity: 0.5 } : undefined}>
          {m.scheduledLocal ?? '—'}
        </AppText>
        {changed ? (
          <AppText variant="readout" style={{ color: (delay ?? 0) > 0 ? colors.warning : colors.success }}>
            {m.estimatedLocal}
          </AppText>
        ) : null}
        {delay ? (
          <AppText variant="caption" style={{ color: delay > 0 ? colors.warning : colors.success }}>
            {t('status.delay', { sign: delay > 0 ? '+' : '−', min: Math.abs(delay) })}
          </AppText>
        ) : null}
      </View>
      {details.length ? <AppText variant="callout">{details.join(' · ')}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  chip: { borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 4 },
  movement: { gap: 2 },
  times: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.md },
});
