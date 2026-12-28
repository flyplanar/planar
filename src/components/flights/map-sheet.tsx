import type { SFSymbol } from 'expo-symbols';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, type ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { runOnJS, ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FLIGHT_SHEET_REST } from '@/components/flight/sheet-detents';
import { useTabBarClearance } from '@/components/tab-clearance';
import { AppText } from '@/components/ui';
import type { FlightStatusReport } from '@planar/shared';
import type { FlightRow } from '@/db/flights';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { withAlpha } from './flight-meta';
import { FlightsMap, type MapBadge } from './flights-map';
import { Glyph } from './glyph';
import { setCollapsed, useMapSheetState, type MapTab } from './map-sheet-state';

const SHEET_RADIUS = 28;
/** Settles without going past its target, like a system sheet: an overshoot would show the map under it. */
const SHEET_SPRING = { duration: 380, dampingRatio: 1 };

/**
 * A map of flights with a list over it that can be dragged down, shared by the Flights and Friends
 * tabs. The list steps aside while a flight is open: only its route and its own sheet remain.
 * Between the two tabs the map glides and the list fades in, as if they were one screen.
 */
export function MapSheet({
  tab,
  title,
  summary,
  actions,
  flights,
  focused = null,
  open = false,
  reports,
  badges,
  cities,
  onOpen,
  children,
}: {
  tab: MapTab;
  title: string;
  summary: string;
  /** Round buttons beside the title. */
  actions: ReactNode;
  flights: readonly FlightRow[];
  /** Flight whose sheet is open: the only route on the map. */
  focused?: FlightRow | null;
  /** A flight sheet covers this screen (its flight may still be loading). */
  open?: boolean;
  /** Statuses and owners of the flights, for the aircraft on the map. */
  reports?: Record<string, FlightStatusReport | null>;
  badges?: Record<string, MapBadge>;
  cities: Record<string, string>;
  /** A route of the map was tapped. */
  onOpen: (flightId: string) => void;
  children: ReactNode;
}) {
  const clearance = useTabBarClearance();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { colors, scheme } = useTheme();
  const collapsed = useMapSheetState((s) => s.collapsed);
  const shown = useMapSheetState((s) => s.shown);
  useFocusEffect(useCallback(() => useMapSheetState.setState({ shown: tab }), [tab]));
  // A link opens a flight straight over this screen, which then never was on top.
  useEffect(() => {
    if (!open) return;
    useMapSheetState.setState({ shown: tab, sheet: tab });
    return () => useMapSheetState.setState({ sheet: null });
  }, [open, tab]);
  // The tab not on screen waits with an empty sheet, and its content fades in once it is.
  const waiting = shown !== null && shown !== tab;
  const contentOpacity = useSharedValue(1);
  useEffect(() => {
    contentOpacity.set(waiting ? 0 : withTiming(1, { duration: 260, reduceMotion: ReduceMotion.Never }));
  }, [contentOpacity, waiting]);
  const contentStyle = useAnimatedStyle(() => ({ opacity: contentOpacity.get() }));

  const expandedTop = insets.top + Math.round(Math.min(320, Math.max(210, height * 0.3)));
  const collapsedTop = Math.min(height - 180, Math.max(expandedTop + 120, height * 0.68));
  const sheetTop = useSharedValue(expandedTop);
  const dragStartTop = useSharedValue(expandedTop);
  const sheetStyle = useAnimatedStyle(() => ({ top: sheetTop.get() }));
  const sheetPan = usePanGesture({
    minDistance: 4,
    onBegin: () => {
      dragStartTop.set(sheetTop.get());
    },
    onUpdate: (event) => {
      sheetTop.set(Math.max(expandedTop, Math.min(collapsedTop, dragStartTop.get() + event.translationY)));
    },
    onDeactivate: () => {
      const down = sheetTop.get() > (expandedTop + collapsedTop) / 2;
      sheetTop.set(withSpring(down ? collapsedTop : expandedTop, SHEET_SPRING));
      runOnJS(setCollapsed)(down);
    },
  });

  const listTop = collapsed ? collapsedTop : expandedTop;
  const restTop = open ? height + SHEET_RADIUS : listTop;
  useEffect(() => {
    sheetTop.set(withSpring(restTop, SHEET_SPRING));
  }, [restTop, sheetTop]);

  return (
    <GestureHandlerRootView style={[styles.fill, { backgroundColor: colors.background }]}>
      <FlightsMap
        flights={flights}
        focused={focused}
        reports={reports}
        badges={badges}
        waiting={shown !== tab}
        cities={cities}
        visibleBottom={open ? Math.round(insets.top + (height - insets.top) * (1 - FLIGHT_SHEET_REST)) : listTop}
        onOpen={onOpen}
      />
      <Animated.View
        style={[
          styles.sheet,
          sheetStyle,
          {
            backgroundColor: colors.background,
            boxShadow: `0 -4px 20px ${withAlpha('#000000', scheme === 'dark' ? 0.5 : 0.12)}`,
          },
        ]}
      >
        <GestureDetector gesture={sheetPan}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={title}
            accessibilityState={{ expanded: !collapsed }}
            onPress={() => setCollapsed(!collapsed)}
            style={styles.handleWrap}
          >
            <View style={[styles.handle, { backgroundColor: colors.textMuted }]} />
          </Pressable>
        </GestureDetector>

        <Animated.ScrollView
          style={[styles.fill, contentStyle]}
          contentInsetAdjustmentBehavior="never"
          scrollIndicatorInsets={{ bottom: clearance.paddingBottom }}
          contentContainerStyle={[styles.content, { paddingBottom: clearance.paddingBottom + spacing.lg }]}
        >
          <View style={styles.header}>
            <View style={styles.headerText}>
              <AppText variant="display" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit>
                {title}
              </AppText>
              <AppText variant="callout" muted style={styles.tabular}>
                {summary}
              </AppText>
            </View>
            {actions}
          </View>
          {children}
        </Animated.ScrollView>
      </Animated.View>
      <View
        pointerEvents="none"
        style={[
          styles.statusFade,
          {
            height: insets.top + spacing.xl,
            backgroundImage: `linear-gradient(180deg, ${colors.background} 55%, ${withAlpha(colors.background, 0)})`,
          },
        ]}
      />
    </GestureHandlerRootView>
  );
}

/** Round button beside the large title, tinted with the accent like a system bordered button. */
export function HeaderButton({ testID, icon, fallback, label, onPress }: { testID: string; icon: SFSymbol; fallback: string; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.headerButton, { backgroundColor: withAlpha(colors.accent, 0.14), opacity: pressed ? 0.6 : 1 }]}
    >
      <Glyph ios={icon} fallback={fallback} size={18} color={colors.accent} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  statusFade: { position: 'absolute', top: 0, left: 0, right: 0 },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
    overflow: 'hidden',
  },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.xs, gap: spacing.xl },
  handleWrap: { height: spacing.lg + spacing.sm, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 34, height: 4, borderRadius: radius.pill, opacity: 0.55 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 2 },
  headerText: { flex: 1, minWidth: 0 },
  headerButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
