import { formatDuration, recordedDelay, STATUS_PROVIDER_INFO, type StatusProviderId } from '@planar/shared';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { delayTone } from '@/components/flights/flight-meta';
import { clockAt } from '@/components/format';
import { SheetRow, SheetSection } from '@/components/kit/flight-sheet';
import { AppText } from '@/components/ui';
import type { FlightRow } from '@/db/flights';
import { flightTrackId } from '@/db/tracks';
import { statusColor } from '@/theme/brand';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

/** What really happened on a finished flight: actual times against the schedule, time lost and the path flown. */
export function FlownSection({ flight }: { flight: FlightRow }) {
  const { t, i18n } = useTranslation();
  const { colors, scheme } = useTheme();
  const [trackId, setTrackId] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void flightTrackId(flight.id)
      .then((id) => active && setTrackId(id))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [flight]);

  const delay = recordedDelay(flight);
  const known = flight.dep_actual_at !== null || flight.arr_actual_at !== null;
  if (!known && !trackId) return null;
  const tone = statusColor[scheme][delayTone(delay)];
  const source = STATUS_PROVIDER_INFO[flight.record_source as StatusProviderId]?.name;
  const side = (label: string, code: string, actual: number | null, scheduled: number | null, place: { lat: number; lon: number }, end: boolean) => {
    const shown = actual ?? scheduled;
    const time = shown === null ? '—' : clockAt(shown, place, i18n.language);
    const planned = scheduled === null ? null : clockAt(scheduled, place, i18n.language);
    const unknown = actual === null && scheduled !== null;
    const moved = planned !== null && planned !== time;
    return (
      <View style={[styles.side, end && styles.end]} accessible accessibilityLabel={[`${label} ${code}`, time, moved ? t('flightSheet.wasTime', { time: planned }) : null, unknown ? t('flown.planned') : null].filter(Boolean).join(', ')}>
        <AppText variant="caption" muted style={styles.kicker}>
          {label} · {code}
        </AppText>
        <AppText variant="title" style={styles.time}>
          {time}
        </AppText>
        {moved ? (
          <AppText variant="callout" muted style={styles.struck}>
            {planned}
          </AppText>
        ) : null}
        {unknown ? (
          <AppText variant="callout" muted>
            {t('flown.planned')}
          </AppText>
        ) : null}
      </View>
    );
  };

  return (
    <SheetSection title={t('flown.title')} footer={source ? t('status.attribution', { name: source }) : undefined}>
      {known ? (
        <View key="times" style={styles.times}>
          {side(t('status.departure'), flight.dep_code, flight.dep_actual_at, flight.dep_scheduled_at, { lat: flight.dep_lat, lon: flight.dep_lon }, false)}
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          {side(t('status.arrival'), flight.arr_code, flight.arr_actual_at, flight.arr_scheduled_at, { lat: flight.arr_lat, lon: flight.arr_lon }, true)}
        </View>
      ) : null}
      {delay !== null ? (
        <SheetRow
          key="delay"
          icon={{ ios: delay > 0 ? 'clock.badge.exclamationmark' : 'checkmark.circle.fill', fallback: '◷', color: tone }}
          label={t(delay > 0 ? 'flown.lost' : delay < 0 ? 'flown.early' : 'flown.onTime')}
          value={delay ? formatDuration(Math.abs(delay)) : null}
        />
      ) : null}
      {flight.dep_actual_at !== null && flight.arr_actual_at !== null ? (
        <SheetRow key="block" icon={{ ios: 'timer', fallback: '◴' }} label={t('flown.block')} value={formatDuration((flight.arr_actual_at - flight.dep_actual_at) / 60_000)} />
      ) : null}
      {trackId ? (
        <SheetRow
          key="track"
          icon={{ ios: 'point.bottomleft.forward.to.point.topright.scurvepath', fallback: '∿' }}
          tone="accent"
          chevron
          label={t('flown.track')}
          onPress={() => router.push({ pathname: '/logbook/track/[id]', params: { id: trackId } })}
        />
      ) : null}
    </SheetSection>
  );
}

const styles = StyleSheet.create({
  times: { flexDirection: 'row', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.lg },
  side: { flex: 1, gap: 2 },
  end: { alignItems: 'flex-end' },
  divider: { width: StyleSheet.hairlineWidth },
  kicker: { textTransform: 'uppercase', letterSpacing: 0.4 },
  time: { fontVariant: ['tabular-nums'] },
  struck: { textDecorationLine: 'line-through', fontVariant: ['tabular-nums'] },
});
