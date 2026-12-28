import { blockTime, formatDuration, STATUS_PROVIDER_INFO, type FlightSign, type FlightStatusReport, type ProviderEndpoint } from '@planar/shared';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { formatKm } from '@/components/format';
import { SheetRow, SheetSection } from '@/components/kit/flight-sheet';
import type { FlightRow } from '@/db/flights';
import { statusColor } from '@/theme/brand';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { GateSign } from './flight/gate-sign';
import { Glyph } from './flight/glyph';
import { timeTone } from './flight/look';
import type { FlightStatusState } from './flight/use-flight-status';
import { placesOf, routeLengthM } from './flight/view';
import { AppText } from './ui';

/** Today's status: departure and arrival times coloured by punctuality, the place to go to now, and the provider's attribution. */
export function FlightStatusCard({ flight, state, sign, unconfirmed = false }: {
  flight: FlightRow;
  state: FlightStatusState;
  sign: FlightSign | null;
  /** It should have landed, but nobody said so: its arrival time is only what was expected. */
  unconfirmed?: boolean;
}) {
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
        {report?.landingSeenBy ? (
          <AppText variant="caption" muted>
            {t('phase.landingSource')}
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
          <Movement kind="arrival" report={report} m={report.arrival} code={flight.arr_code} delay={unconfirmed ? null : report.arrivalDelayMinutes} unconfirmed={unconfirmed} />
        </View>
      ) : null}
      {report && sign ? <GateSign key="sign" sign={sign} /> : null}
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
  unconfirmed = false,
}: {
  kind: 'departure' | 'arrival';
  report: FlightStatusReport;
  m: ProviderEndpoint;
  code: string;
  delay?: number | null;
  unconfirmed?: boolean;
}) {
  const { t } = useTranslation();
  const { colors, scheme } = useTheme();
  const changed = !!m.estimatedLocal && !!m.scheduledLocal && m.estimatedLocal !== m.scheduledLocal;
  const shown = (changed ? m.estimatedLocal : (m.scheduledLocal ?? m.estimatedLocal)) ?? null;
  const tone = shown && !unconfirmed ? statusColor[scheme][timeTone(report, delay)] : colors.textMuted;
  const cancelled = report.status === 'cancelled';
  const done = !cancelled && !!(m.gateTime.actual ?? m.runwayTime.actual);
  const label = kind === 'departure' ? t(done ? 'phase.leftAt' : 'status.departure') : t(done ? (m.gateTime.actual ? 'phase.arrivedTime' : 'phase.landedTime') : unconfirmed ? 'phase.expectedArrival' : 'status.arrival');
  const punctuality = cancelled
    ? t('status.values.cancelled')
    : delay == null || !shown
      ? null
      : delay === 0
        ? t('phase.onTime')
        : t(delay > 0 ? 'flightSheet.late' : 'flightSheet.early', { delay: formatDuration(Math.abs(delay)) });
  const summary = [`${label} ${shown ?? '—'}`, m.iata ?? code, changed ? t('flightSheet.wasTime', { time: m.scheduledLocal }) : null, punctuality].filter(Boolean).join(', ');
  const end = kind === 'arrival';

  return (
    <View style={[styles.movement, end ? styles.alignEnd : null]} accessible accessibilityLabel={summary}>
      <AppText variant="callout" muted numberOfLines={1}>
        {label}
      </AppText>
      <View style={[styles.sub, end ? styles.subEnd : null]}>
        <AppText style={[styles.time, { color: tone }, cancelled ? styles.struck : null]} numberOfLines={1}>
          {shown ?? '—'}
        </AppText>
        {changed ? (
          <AppText variant="callout" muted style={[styles.struck, styles.tabular]}>
            {m.scheduledLocal}
          </AppText>
        ) : null}
      </View>
      {punctuality ? (
        <AppText variant="callout" style={[styles.delay, end ? styles.right : null, { color: tone }]}>
          {punctuality}
        </AppText>
      ) : null}
    </View>
  );
}

/** Plain label and value rows: terminals, desk, gate, belt, seat, aircraft and route facts. What the yellow sign shows is left out. */
export function FlightDetailsSection({ flight, report, sign }: { flight: FlightRow; report: FlightStatusReport | null | undefined; sign: FlightSign | null }) {
  const { t, i18n } = useTranslation();
  const places = placesOf(flight, report);
  const depCode = report?.departure.iata ?? flight.dep_code;
  const arrCode = report?.arrival.iata ?? flight.arr_code;
  const dist = routeLengthM(flight);
  const time = blockTime(flight, report, dist);
  const departing = sign?.kind === 'desk' || sign?.kind === 'gate' || sign?.kind === 'terminal';
  const arriving = !!sign && !departing;
  const rows = [
    { key: 'dep-terminal', icon: { ios: 'building.2', fallback: '▦' }, tag: 'terminal', code: depCode, value: departing ? null : places.depTerminal },
    { key: 'dep-desk', icon: { ios: 'person.crop.rectangle', fallback: '▤' }, tag: 'desk', code: depCode, value: sign?.kind === 'desk' ? null : places.depDesk },
    { key: 'dep-gate', icon: { ios: 'arrow.up.forward', fallback: '↗' }, tag: 'gate', code: depCode, value: sign?.kind === 'gate' ? null : places.depGate },
    { key: 'arr-terminal', icon: { ios: 'building.2', fallback: '▦' }, tag: 'terminal', code: arrCode, value: arriving ? null : places.arrTerminal },
    { key: 'arr-gate', icon: { ios: 'arrow.down.forward', fallback: '↘' }, tag: 'gate', code: arrCode, value: sign?.kind === 'arrivalGate' ? null : places.arrGate },
    { key: 'arr-belt', icon: { ios: 'suitcase.rolling', fallback: '◫' }, tag: 'belt', code: arrCode, value: sign?.kind === 'belt' ? null : places.arrBelt },
  ] as const;

  return (
    <SheetSection title={t('flightSheet.details')}>
      {rows.map(({ key, icon, tag, code, value }) => (value ? <SheetRow key={key} icon={icon} label={`${t(`flightSheet.tag.${tag}`)} · ${code}`} value={value} /> : null))}
      {flight.seat ? <SheetRow key="seat" icon={{ ios: 'carseat.right', fallback: '◼' }} label={t('flightSheet.seat')} value={flight.seat} /> : null}
      <SheetRow key="distance" icon={{ ios: 'point.topleft.down.to.point.bottomright.curvepath', fallback: '↔' }} label={t('flights.distance')} value={formatKm(dist, i18n.language)} />
      <SheetRow key="duration" icon={{ ios: 'clock', fallback: '◷' }} label={t(time.estimated ? 'flights.duration' : 'flights.durationPlanned')} value={formatDuration(time.minutes)} />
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
  right: { textAlign: 'right' },
  tabular: { fontVariant: ['tabular-nums'] },
  time: { fontSize: 31, lineHeight: 38, fontWeight: '600', fontVariant: ['tabular-nums'] },
  struck: { textDecorationLine: 'line-through' },
  sub: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: spacing.sm },
  subEnd: { justifyContent: 'flex-end' },
  delay: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  attribution: { alignSelf: 'flex-start', minHeight: 28, justifyContent: 'center' },
});
