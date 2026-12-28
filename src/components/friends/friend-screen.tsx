import { distanceM, flightPhase } from '@planar/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, SectionList, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AirlineLogo } from '@/components/flights/airline-logo';
import { FlightCard } from '@/components/flights/flight-card';
import { withAlpha } from '@/components/flights/flight-meta';
import { FlightsMap } from '@/components/flights/flights-map';
import { Glyph } from '@/components/flights/glyph';
import { GroupRow, InsetGroup, SectionHeader } from '@/components/flights/inset-group';
import { useDisplayFlightNumber } from '@/components/flights/use-display-flight-number';
import { formatFlightDate, formatKm } from '@/components/format';
import { useTabBarClearance } from '@/components/tab-clearance';
import { AppText } from '@/components/ui';
import { loadCities } from '@/db/cities';
import { refreshFriendStatuses } from '@/friends/status';
import type { FriendFlight } from '@/friends/store';
import { refreshFriends } from '@/friends/sync';
import { openFriendFlight, useFriendFlights, useOpenFriendFlight } from '@/friends/use-friends';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { FriendAvatar } from './avatar';

const SHEET_RADIUS = 28;

const kmOf = (f: FriendFlight) => distanceM({ lat: f.dep_lat, lon: f.dep_lon }, { lat: f.arr_lat, lon: f.arr_lon });

/** A friend's flights: their routes on the map, what is ahead, then their past flights by year. */
export function FriendScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const clearance = useTabBarClearance();
  const data = useFriendFlights(id);
  const [now, setNow] = useState(() => new Date());
  const [cities, setCities] = useState<Record<string, string>>({});

  useEffect(() => {
    void refreshFriends().then(refreshFriendStatuses);
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const friend = data?.friends[0];
  // Removed, or ended by the friend while this page was open: there is nothing left to show.
  const gone = data !== null && !friend?.follow;
  useEffect(() => {
    if (gone && router.canGoBack()) router.back();
  }, [gone]);

  const { ahead, years, km } = useMemo(() => {
    const flights = data?.flights ?? [];
    const over = (f: FriendFlight) => flightPhase(f, data?.statuses[f.id], now) === 'over';
    const past = flights.filter(over).reverse();
    const byYear = new Map<string, FriendFlight[]>();
    for (const flight of past) {
      const year = flight.departure_date.slice(0, 4);
      byYear.set(year, [...(byYear.get(year) ?? []), flight]);
    }
    return {
      ahead: flights.filter((f) => !over(f)),
      years: [...byYear].map(([title, rows]) => ({ title, data: rows })),
      km: flights.reduce((sum, f) => sum + kmOf(f), 0),
    };
  }, [data, now]);

  useEffect(() => {
    let active = true;
    void loadCities(ahead).then((found) => active && setCities(found));
    return () => {
      active = false;
    };
  }, [ahead]);

  const top = insets.top + Math.round(Math.min(320, Math.max(210, height * 0.3)));
  const { focused } = useOpenFriendFlight(data?.flights ?? []);
  const mapFlights = ahead.length ? ahead : (years[0]?.data ?? []);

  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ title: '', headerTransparent: true }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon="ellipsis"
          accessibilityLabel={t('friends.manage')}
          onPress={() => router.push({ pathname: '/friends/settings', params: { id } })}
        />
      </Stack.Toolbar>
      <FlightsMap flights={mapFlights} focused={focused} reports={data?.statuses} cities={cities} visibleBottom={top} onOpen={openFriendFlight} />
      <View style={[styles.sheet, { top, backgroundColor: colors.background, boxShadow: `0 -4px 20px ${withAlpha('#000000', scheme === 'dark' ? 0.5 : 0.12)}` }]}>
        <SectionList
          sections={years}
          keyExtractor={(flight) => flight.id}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={[styles.content, { paddingBottom: clearance.paddingBottom + spacing.lg }]}
          renderSectionHeader={({ section }) => (
            <View style={styles.year}>
              <SectionHeader title={section.title} count={section.data.length} />
            </View>
          )}
          renderItem={({ item, index, section }) => <PastFlight flight={item} first={index === 0} last={index === section.data.length - 1} />}
          ListHeaderComponent={
            friend ? (
              <View style={styles.top}>
                <View style={styles.header}>
                  <FriendAvatar id={friend.id} name={friend.name} size={56} />
                  <View style={styles.headerText}>
                    <AppText variant="display" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit>
                      {friend.name}
                    </AppText>
                    <AppText variant="callout" muted style={styles.tabular}>
                      {data?.flights.length
                        ? `${t('friends.flightCount', { count: data.flights.length })} · ${formatKm(km, i18n.language)}`
                        : t('friends.noFlights')}
                    </AppText>
                  </View>
                </View>
                {friend.share ? null : (
                  <InsetGroup>
                    <GroupRow
                      icon="square.and.arrow.up"
                      fallback="↑"
                      label={t('friends.shareBack', { name: friend.name })}
                      onPress={() => router.push({ pathname: '/friends/settings', params: { id } })}
                      last
                    />
                  </InsetGroup>
                )}
                {ahead.length ? (
                  <View style={styles.section}>
                    <SectionHeader title={t('flights.upcoming')} count={ahead.length} />
                    {ahead.map((flight) => (
                      <FlightCard key={flight.id} flight={flight} report={data?.statuses[flight.id]} cities={cities} now={now} />
                    ))}
                  </View>
                ) : null}
              </View>
            ) : undefined
          }
        />
      </View>
    </View>
  );
}

function PastFlight({ flight, first, last }: { flight: FriendFlight; first: boolean; last: boolean }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const number = useDisplayFlightNumber(flight);
  const date = formatFlightDate(flight.departure_date, i18n.language);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={t('flights.openHint')}
      onPress={() => openFriendFlight(flight.id)}
      accessibilityLabel={[t('flights.routeLabel', { from: flight.dep_code, to: flight.arr_code }), number, date].filter(Boolean).join(', ')}
      style={({ pressed }) => [styles.past, { backgroundColor: pressed ? colors.surfaceMuted : colors.surface }, first && styles.first, last && styles.last]}
    >
      <AirlineLogo code={number ? flight.carrier : null} size={28} />
      <View style={[styles.pastMain, !last && { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth }]}>
        <View style={styles.headerText}>
          <AppText numberOfLines={1} style={styles.route}>
            {flight.dep_code} → {flight.arr_code}
          </AppText>
          {number ? (
            <AppText variant="caption" muted numberOfLines={1}>
              {number}
            </AppText>
          ) : null}
        </View>
        <AppText variant="callout" muted style={styles.tabular}>
          {date}
        </AppText>
        <Glyph ios="chevron.right" fallback="›" size={12} color={colors.textMuted} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
    overflow: 'hidden',
  },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.xl },
  top: { gap: spacing.xl },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headerText: { flex: 1, minWidth: 0 },
  section: { gap: spacing.sm + 2 },
  year: { paddingTop: spacing.xl, paddingBottom: spacing.sm + 2 },
  past: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingLeft: spacing.lg, minHeight: 56 },
  pastMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', gap: spacing.sm, paddingVertical: spacing.sm, paddingRight: spacing.lg },
  route: { fontWeight: '600' },
  first: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderCurve: 'continuous' },
  last: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg, borderCurve: 'continuous' },
});
