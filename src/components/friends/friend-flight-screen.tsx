import { flightRecordOf, isFlightOver } from '@planar/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { FlightFacts, FlightSheetLayout, RefreshRow, useCloseWithTab } from '@/components/flight/flight-screen';
import { useStatusFrom, type StatusSource } from '@/components/flight/use-flight-status';
import { Glyph } from '@/components/flights/glyph';
import { SheetSection } from '@/components/kit/flight-sheet';
import { AppText } from '@/components/ui';
import { refreshFriendStatus } from '@/friends/status';
import { friendFlightStatuses, type Friend, type FriendFlight } from '@/friends/store';
import { useFriendFlight } from '@/friends/use-friends';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { FriendAvatar } from './avatar';

/** Looked up with this user's own provider: a friend only sends the flight itself, never its status or their seat. */
const FRIENDS: StatusSource<FriendFlight> = {
  read: async (flight) => (await friendFlightStatuses())[flight.id] ?? null,
  refresh: refreshFriendStatus,
};

const leave = () => (router.canGoBack() ? router.back() : router.replace('/friends'));

function FriendFlightSheet({ friend, flight }: { friend: Friend; flight: FriendFlight }) {
  const status = useStatusFrom(FRIENDS, flight);
  const { report } = status;
  const [openedAt] = useState(() => new Date());
  const over = isFlightOver(flight, report, openedAt);
  // The real times of a friend's flight are not kept with it: they come from the report.
  const known = useMemo((): FriendFlight => {
    const record = report && over ? flightRecordOf(report) : null;
    return record ? { ...flight, ...record, registration: report?.aircraft?.registration ?? null, record_source: report?.source ?? report?.provider ?? null } : flight;
  }, [flight, over, report]);
  return (
    <FlightSheetLayout flight={known} status={status} onClose={leave}>
      <FriendRow friend={friend} />
      <FlightFacts flight={known} status={status} over={over} />
      {status.hasNumber && status.hasKey ? (
        <SheetSection>
          <RefreshRow status={status} over={over} />
        </SheetSection>
      ) : null}
    </FlightSheetLayout>
  );
}

/** Whose flight it is, one tap from all their flights. */
function FriendRow({ friend }: { friend: Friend }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Pressable
      testID="friend-flight-owner"
      accessibilityRole="button"
      accessibilityLabel={`${friend.name}, ${t('friends.allFlights')}`}
      onPress={() => router.dismissTo({ pathname: '/friends/[id]', params: { id: friend.id } })}
      style={({ pressed }) => [styles.friend, { backgroundColor: pressed ? colors.surfaceMuted : colors.surface }]}
    >
      <FriendAvatar id={friend.id} name={friend.name} size={36} />
      <View style={styles.text}>
        <AppText variant="headline" numberOfLines={1}>
          {friend.name}
        </AppText>
        <AppText variant="caption" muted numberOfLines={1}>
          {t('friends.allFlights')}
        </AppText>
      </View>
      <Glyph ios="chevron.right" fallback="›" size={13} color={colors.textMuted} />
    </Pressable>
  );
}

/** A friend's flight: everything there is to know about it, but nothing personal. */
export function FriendFlightScreen() {
  useCloseWithTab(true);
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const data = useFriendFlight(id);
  // Made private, deleted or no longer shared while the sheet was open: there is nothing left to show.
  const gone = data !== null && (!data.friend?.follow || !data.flight);
  useEffect(() => {
    if (gone) leave();
  }, [gone]);
  if (!data?.friend?.follow || !data.flight) return <ActivityIndicator style={[styles.loading, { backgroundColor: colors.background }]} />;
  return <FriendFlightSheet friend={data.friend} flight={data.flight} />;
}

const styles = StyleSheet.create({
  loading: { flex: 1 },
  friend: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 60, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radius.lg, borderCurve: 'continuous' },
  text: { flex: 1, minWidth: 0 },
});
