import { flightPhase } from '@planar/shared';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { flightState } from '@/components/flights/flight-meta';
import { Glyph } from '@/components/flights/glyph';
import { InsetGroup, SectionHeader } from '@/components/flights/inset-group';
import { useDisplayFlightNumber } from '@/components/flights/use-display-flight-number';
import { AppText } from '@/components/ui';
import type { FriendFlight } from '@/friends/store';
import type { FriendsFlights } from '@/friends/use-friends';
import { statusColor } from '@/theme/brand';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { FriendAvatar } from './avatar';

const MAX_ROWS = 4;
const AVATAR = 36;

/** Friends' flights under way or ahead, soonest first, below the user's own. */
export function FriendsSection({ data, now }: { data: FriendsFlights | null; now: Date }) {
  const { t } = useTranslation();
  const flights = (data?.flights ?? []).filter((f) => flightPhase(f, data?.statuses[f.id], now) !== 'over').slice(0, MAX_ROWS);
  if (!data || !flights.length) return null;
  return (
    <View style={styles.section}>
      <SectionHeader title={t('friends.theirFlights')} />
      <InsetGroup>
        {flights.map((flight, index) => (
          <Row
            key={flight.id}
            flight={flight}
            name={data.friends.find((f) => f.id === flight.friendId)?.name ?? ''}
            report={data.statuses[flight.id]}
            now={now}
            last={index === flights.length - 1}
          />
        ))}
      </InsetGroup>
    </View>
  );
}

function Row({ flight, name, report, now, last }: { flight: FriendFlight; name: string; report: FriendsFlights['statuses'][string] | undefined; now: Date; last: boolean }) {
  const { t } = useTranslation();
  const { colors, scheme } = useTheme();
  const number = useDisplayFlightNumber(flight);
  const { status, countdown } = flightState(flight, report, now, t);
  const route = `${flight.dep_code} → ${flight.arr_code}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[name, t('flights.routeLabel', { from: flight.dep_code, to: flight.arr_code }), number, countdown, status?.label].filter(Boolean).join(', ')}
      onPress={() => router.push({ pathname: '/friend/[id]', params: { id: flight.friendId } })}
    >
      {({ pressed }) => (
        <View style={[styles.row, { backgroundColor: pressed ? colors.surfaceMuted : colors.surface }]}>
          <FriendAvatar id={flight.friendId} name={name} size={AVATAR} />
          <View style={[styles.main, !last && { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth }]}>
            <View style={styles.text}>
              <AppText variant="headline" numberOfLines={1}>
                {name}
              </AppText>
              <AppText variant="callout" muted numberOfLines={1}>
                {[route, number].filter(Boolean).join(' · ')}
              </AppText>
            </View>
            <View style={styles.trailing}>
              {countdown ? (
                <AppText variant="callout" muted numberOfLines={1} style={styles.tabular}>
                  {countdown}
                </AppText>
              ) : null}
              {status ? (
                <AppText variant="caption" numberOfLines={1} style={{ color: statusColor[scheme][status.tone] }}>
                  {status.label}
                </AppText>
              ) : null}
            </View>
            <Glyph ios="chevron.right" fallback="›" size={13} color={colors.textMuted} />
          </View>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm + 2 },
  tabular: { fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingLeft: spacing.lg, minHeight: 64 },
  main: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', gap: spacing.sm, paddingVertical: spacing.md, paddingRight: spacing.lg },
  text: { flex: 1, minWidth: 0 },
  trailing: { alignItems: 'flex-end', maxWidth: '42%' },
});
