import { distanceM, estimateBlockMinutes, formatDuration, STATUS_PROVIDER_INFO, type FlightStatusReport, type ProviderEndpoint } from '@planar/shared';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { formatKm } from '@/components/format';
import { SheetRow, SheetSection } from '@/components/kit/flight-sheet';
import type { FlightRow } from '@/db/flights';
import { statusColor } from '@/theme/brand';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { Glyph } from './flight/glyph';
import { timeTone } from './flight/look';
import type { FlightStatusState } from './flight/use-flight-status';
import { AppText } from './ui';

/** Today's status: departure and arrival times coloured by punctuality, with the provider's attribution. */
export function FlightStatusCard({ flight, state }: { flight: FlightRow; state: FlightStatusState }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { report, hasKey, hasNumber, note } = state;

  if (!hasNumber || hasKey === null || report === undefined) return null;
  // Nothing fetched yet and nothing to say: the refresh action below the sheet fetches it.
  if (hasKey && !report && !note) return null;

  const fetchedToday = report ? new Date(report.fetchedAt).toDateString() === new Date().toDateString() : false;
  const updated = report
    ? new Intl.DateTimeFormat(i18n.language, fetchedToday ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(
        report.fetchedAt,
      )
    : null;
  const provider = report ? (report.attribution ?? STATUS_PROVIDER_INFO[report.provider] ?? STATUS_PROVIDER_INFO.aerodatabox) : null;

  const footer =
    updated || provider ? (
      <>
        {updated ? (
          <AppText variant="caption" muted>
            {t(fetchedToday ? 'status.updated' : 'status.updatedOn', { time: updated })}
          </AppText>
        ) : null}
        {provider ? (
          // Each report keeps the attribution of the provider it came from, even after a switch.
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(provider.url)} hitSlop={12} style={styles.attribution}>
            <AppText variant="caption" style={{ color: colors.accent }}>
              {t('status.attribution', { name: provider.name })}
            </AppText>
          </Pressable>
        ) : null}
      </>
    ) : null;

  return (
    <SheetSection title={t('status.title')} footer={footer} inset={0}>
      {!hasKey ? (
        <View key="no-key" style={styles.block}>
          <AppText variant="callout" muted>
            {t('status.noKey')}
          </AppText>
        </View>
      ) : null}
      {!hasKey ? (
        <SheetRow
          key="configure"
          icon={{ ios: 'gearshape', fallback: '⚙' }}
          label={t('status.configure')}
          tone="accent"
          chevron
          onPress={() => router.push('/settings/status')}
        />
      ) : null}
      {report ? (
        <View key="times" style={styles.times}>
          <Movement kind="departure" report={report} m={report.departure} code={flight.dep_code} delay={report.delayMinutes} />
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <Movement kind="arrival" report={report} m={report.arrival} code={flight.arr_code} delay={report.arrivalDelayMinutes} />
        </View>
      ) : null}
      {note ? (
        <View key="note" style={[styles.block, styles.note]} accessible accessibilityLiveRegion="polite">
          <Glyph ios="exclamationmark.triangle.fill" fallback="⚠" size={15} color={colors.warning} />
          <AppText variant="callout" style={[styles.flex, { color: colors.warning }]}>
            {note}
          </AppText>
        </View>
      ) : null}
    </SheetSection>
  );
}

/** One side of the status: big time in the punctuality colour, the schedule struck through when it moved. */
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
  const changed = !!m.estimatedLocal && !!m.scheduledLocal && m.estimatedLocal !== m.scheduledLocal;
  const shown = (changed ? m.estimatedLocal : (m.scheduledLocal ?? m.estimatedLocal)) ?? null;
  const tone = shown ? statusColor[scheme][timeTone(report, delay)] : colors.textMuted;
  const cancelled = report.status === 'cancelled';
  const label = kind === 'departure' ? t('status.departure') : t('status.arrival');
  const delayText = delay ? t('status.delay', { sign: delay > 0 ? '+' : '−', delay: formatDuration(Math.abs(delay)) }) : null;
  const summary = [
    `${label} ${m.iata ?? code}`,
    shown ?? '—',
    cancelled ? t('status.values.cancelled') : null,
    changed ? t('flightSheet.wasTime', { time: m.scheduledLocal }) : null,
    delay ? t(delay > 0 ? 'flightSheet.late' : 'flightSheet.early', { delay: formatDuration(Math.abs(delay)) }) : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <View style={[styles.movement, kind === 'arrival' ? styles.alignEnd : null]} accessible accessibilityLabel={summary}>
      <AppText variant="caption" muted style={styles.kicker}>
        {label} · {m.iata ?? code}
      </AppText>
      <AppText style={[styles.time, { color: tone }, cancelled ? styles.struck : null]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>
        {shown ?? '—'}
      </AppText>
      {changed || delayText ? (
        <View style={[styles.sub, kind === 'arrival' ? styles.subEnd : null]}>
          {changed ? (
            <AppText variant="callout" muted style={styles.struck}>
              {m.scheduledLocal}
            </AppText>
          ) : null}
          {delayText ? (
            <AppText variant="callout" style={[styles.delay, { color: tone }]}>
              {delayText}
            </AppText>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** Plain label and value rows: terminals, desk, gate, belt, seat, aircraft and route facts. */
export function FlightDetailsSection({ flight, report }: { flight: FlightRow; report: FlightStatusReport | null | undefined }) {
  const { t, i18n } = useTranslation();
  const dep = report?.departure;
  const arr = report?.arrival;
  // Statuses are only kept for a few days: after that, the places are those saved with the flight.
  const places = {
    depTerminal: dep?.terminal ?? flight.dep_terminal,
    depDesk: dep?.checkInDesk ?? flight.dep_desk,
    depGate: dep?.gate ?? flight.dep_gate,
    arrTerminal: arr?.terminal ?? flight.arr_terminal,
    arrGate: arr?.gate ?? flight.arr_gate,
    arrBelt: arr?.baggageBelt ?? flight.arr_belt,
  };
  const depCode = dep?.iata ?? flight.dep_code;
  const arrCode = arr?.iata ?? flight.arr_code;
  const dist = distanceM({ lat: flight.dep_lat, lon: flight.dep_lon }, { lat: flight.arr_lat, lon: flight.arr_lon });
  const planned = flight.duration_min && flight.duration_min > 0 ? flight.duration_min : null;
  const at = (label: string, code: string) => `${label} · ${code}`;

  return (
    <SheetSection title={t('flightSheet.details')}>
      {places.depTerminal ? <SheetRow key="dep-terminal" icon={{ ios: 'building.2', fallback: '▦' }} label={at(t('flightSheet.tag.terminal'), depCode)} value={places.depTerminal} /> : null}
      {places.depDesk ? (
        <SheetRow key="dep-desk" icon={{ ios: 'person.crop.rectangle', fallback: '▤' }} label={at(t('flightSheet.tag.desk'), depCode)} value={places.depDesk} />
      ) : null}
      {places.depGate ? <SheetRow key="dep-gate" icon={{ ios: 'door.left.hand.open', fallback: '▯' }} label={at(t('flightSheet.tag.gate'), depCode)} value={places.depGate} /> : null}
      {places.arrTerminal ? <SheetRow key="arr-terminal" icon={{ ios: 'building.2', fallback: '▦' }} label={at(t('flightSheet.tag.terminal'), arrCode)} value={places.arrTerminal} /> : null}
      {places.arrGate ? <SheetRow key="arr-gate" icon={{ ios: 'door.left.hand.open', fallback: '▯' }} label={at(t('flightSheet.tag.gate'), arrCode)} value={places.arrGate} /> : null}
      {places.arrBelt ? (
        <SheetRow key="arr-belt" icon={{ ios: 'suitcase.rolling', fallback: '◫' }} label={at(t('flightSheet.tag.belt'), arrCode)} value={places.arrBelt} />
      ) : null}
      {flight.seat ? <SheetRow key="seat" icon={{ ios: 'carseat.right', fallback: '◼' }} label={t('flightSheet.seat')} value={flight.seat} /> : null}
      <SheetRow key="distance" icon={{ ios: 'point.topleft.down.to.point.bottomright.curvepath', fallback: '↔' }} label={t('flights.distance')} value={formatKm(dist, i18n.language)} />
      <SheetRow key="duration" icon={{ ios: 'clock', fallback: '◷' }} label={t(planned ? 'flights.durationPlanned' : 'flights.duration')} value={formatDuration(planned ?? estimateBlockMinutes(dist))} />
    </SheetSection>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  block: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  note: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  times: { flexDirection: 'row', alignItems: 'stretch', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.lg },
  divider: { width: StyleSheet.hairlineWidth },
  movement: { flex: 1, gap: 2 },
  alignEnd: { alignItems: 'flex-end' },
  kicker: { textTransform: 'uppercase', letterSpacing: 0.4 },
  time: { fontSize: 34, lineHeight: 41, fontWeight: '600', fontVariant: ['tabular-nums'] },
  struck: { textDecorationLine: 'line-through' },
  sub: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: spacing.sm },
  subEnd: { justifyContent: 'flex-end' },
  delay: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  attribution: { alignSelf: 'flex-start', minHeight: 28, justifyContent: 'center' },
});
