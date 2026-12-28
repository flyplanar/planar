import { flightPhase } from '@planar/shared';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Pressable, StyleSheet, View } from 'react-native';
import { FlightCard } from '@/components/flights/flight-card';
import { Glyph } from '@/components/flights/glyph';
import { GroupRow, InsetGroup, SectionHeader } from '@/components/flights/inset-group';
import { HeaderButton, MapSheet } from '@/components/flights/map-sheet';
import { FriendAvatar, friendColor, initialOf } from '@/components/friends/avatar';
import { AppText } from '@/components/ui';
import { loadCities } from '@/db/cities';
import { useFriendsActivity } from '@/friends/activity';
import { refreshFriendStatuses } from '@/friends/status';
import type { Friend, FriendFlight } from '@/friends/store';
import { refreshFriends } from '@/friends/sync';
import { openFriendFlight, useOpenFriendFlight, useUpcomingFriendFlights } from '@/friends/use-friends';
import { useFollowFleet } from '@/providers/live-aircraft';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const invite = () => router.push('/friends/invite');
const follow = () => router.push('/friends/follow');
const openFriend = (id: string) => router.push({ pathname: '/friends/[id]', params: { id } });

/** Where friends are and where they fly next: the Flights tab, with everyone's flights but one's own. */
export default function FriendsScreen() {
  const { t } = useTranslation();
  const data = useUpcomingFriendFlights();
  const offline = useFriendsActivity((s) => s.offline);
  const [now, setNow] = useState(() => new Date());
  const [cities, setCities] = useState<Record<string, string>>({});

  useFocusEffect(
    useCallback(() => {
      setNow(new Date());
      void refreshFriends().then(refreshFriendStatuses);
      const timer = setInterval(() => setNow(new Date()), 60_000);
      return () => clearInterval(timer);
    }, []),
  );

  const { current, upcoming } = useMemo(() => {
    const groups = { current: [] as FriendFlight[], upcoming: [] as FriendFlight[] };
    for (const flight of data?.flights ?? []) {
      const phase = flightPhase(flight, data?.statuses[flight.id], now);
      if (phase !== 'over') groups[phase].push(flight);
    }
    return groups;
  }, [data, now]);
  const flights = useMemo(() => [...current, ...upcoming], [current, upcoming]);

  useEffect(() => {
    let active = true;
    void loadCities(flights).then((found) => active && setCities(found));
    return () => {
      active = false;
    };
  }, [flights]);

  useFollowFleet(current, data?.statuses);
  const badges = useMemo(() => {
    const names = new Map(data?.friends.map(({ id, name }) => [id, name]));
    return Object.fromEntries(flights.map(({ id, friendId }) => [id, { initial: initialOf(names.get(friendId) ?? ''), color: friendColor(friendId) }]));
  }, [data, flights]);

  const { open, focused } = useOpenFriendFlight(flights);
  const friends = data?.friends ?? [];
  const followed = friends.filter((f) => f.follow);
  const nameOf = (id: string) => friends.find((f) => f.id === id)?.name ?? '';
  const summary = !data
    ? ' '
    : current.length
      ? t('friends.flyingNow', { count: current.length })
      : upcoming.length
        ? t('flights.upcomingCount', { count: upcoming.length })
        : t(followed.length ? 'friends.allGrounded' : 'friends.tagline');

  const section = (title: string, list: readonly FriendFlight[]) =>
    list.length ? (
      <View style={styles.section}>
        <SectionHeader title={title} count={list.length} />
        {list.map((flight) => (
          <FlightCard
            key={flight.id}
            flight={flight}
            report={data?.statuses[flight.id]}
            cities={cities}
            now={now}
            friend={{ id: flight.friendId, name: nameOf(flight.friendId) }}
          />
        ))}
      </View>
    ) : null;

  return (
    <MapSheet
      tab="friends"
      title={t('friends.title')}
      summary={summary}
      actions={
        friends.length ? (
          <>
            <HeaderButton testID="friends-manage" icon="slider.horizontal.3" fallback="≡" label={t('friends.manage')} onPress={() => router.push('/friends/list')} />
            <HeaderButton testID="friends-invite" icon="person.badge.plus" fallback="+" label={t('friends.shareMine')} onPress={invite} />
          </>
        ) : null
      }
      flights={flights}
      cities={cities}
      focused={focused}
      open={open}
      reports={data?.statuses}
      badges={badges}
      onOpen={openFriendFlight}
    >
      {data && !friends.length ? <NoFriends /> : null}
      {followed.length ? <FriendStrip friends={followed} /> : null}
      {offline && friends.length ? (
        <AppText variant="callout" muted accessibilityLiveRegion="polite">
          {t('friends.offline')}
        </AppText>
      ) : null}
      {section(t('friends.inTheAir'), current)}
      {section(t('flights.upcoming'), upcoming)}
      {friends.length && !flights.length ? (
        <View style={styles.section}>
          <SectionHeader title={t('flights.upcoming')} />
          <InsetGroup>
            <GroupRow icon="calendar" fallback="▢" label={t(followed.length ? 'friends.noneAhead' : 'friends.followNobody')} last={followed.length > 0} />
            {followed.length ? null : <GroupRow icon="link" fallback="↗" label={t('friends.gotLink')} onPress={follow} last />}
          </InsetGroup>
        </View>
      ) : null}
    </MapSheet>
  );
}

/** Friends whose flights are followed, one tap from their page. */
function FriendStrip({ friends }: { friends: readonly Friend[] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.stripContent}>
      {friends.map((friend) => (
        <Pressable
          key={friend.id}
          accessibilityRole="button"
          accessibilityLabel={friend.name}
          onPress={() => openFriend(friend.id)}
          style={({ pressed }) => [styles.person, { opacity: pressed ? 0.6 : 1 }]}
        >
          <FriendAvatar id={friend.id} name={friend.name} size={56} />
          <AppText variant="caption" numberOfLines={1} style={styles.personName}>
            {friend.name}
          </AppText>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function NoFriends() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      <View style={styles.empty}>
        <Glyph ios="person.2.fill" fallback="●" size={44} color={colors.textMuted} />
        <AppText variant="title" accessibilityRole="header" style={styles.emptyTitle}>
          {t('friends.emptyTitle')}
        </AppText>
        <AppText variant="callout" muted style={styles.center}>
          {t('friends.emptyBody')}
        </AppText>
      </View>
      <InsetGroup>
        <GroupRow testID="friends-invite" icon="square.and.arrow.up" fallback="↑" label={t('friends.shareMine')} onPress={invite} />
        <GroupRow testID="friends-follow" icon="link" fallback="↗" label={t('friends.gotLink')} onPress={follow} last />
      </InsetGroup>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm + 2 },
  // Runs to both edges of the sheet while the first avatar stays aligned with the title.
  strip: { marginHorizontal: -spacing.lg },
  stripContent: { paddingHorizontal: spacing.lg, gap: spacing.lg },
  person: { width: 64, alignItems: 'center', gap: spacing.xs + 2 },
  personName: { textAlign: 'center' },
  empty: { alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.lg },
  emptyTitle: { fontWeight: '700', textAlign: 'center', marginTop: spacing.sm },
  center: { textAlign: 'center' },
});
