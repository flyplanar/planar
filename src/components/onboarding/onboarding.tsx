/**
 * First launch, told as one flight. It starts seated in a dark cabin: the blind is pulled up with
 * the finger, the camera goes through the window, and the pages then scrub a single sky from
 * sunrise to space and back to sunset (components/onboarding/scene.ts).
 */
import { Canvas, useClock } from '@shopify/react-native-skia';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { Glyph } from '@/components/flights/glyph';
import { Cabin } from '@/components/onboarding/cabin';
import { ExampleGlobe, InstanceTower, LiveDials, PageText, PreparedFlight, ROUNDED } from '@/components/onboarding/pages';
import { cabinWindow, LAST_PAGE, PAGES } from '@/components/onboarding/scene';
import { Sky } from '@/components/onboarding/sky';
import { hapticKnock, hapticTick } from '@/haptics';
import { useSettings } from '@/settings/store';
import { spacing } from '@/theme/tokens';

type Exit = 'add' | 'import' | 'instance' | 'explore';

const EXIT_ROUTES = { add: '/add', import: '/settings/import-flighty', instance: '/settings/instance' } as const;

/** Let go past this point and the blind goes up on its own. */
const OPEN_AT = 0.42;
const TRACK_WIDTH = 108;

function finish(exit: Exit): void {
  // The root layout mounts the tabs as soon as the flag is set; navigate once they are there.
  useSettings.getState().setOnboardingDone(true);
  setTimeout(() => {
    // Replayed from Settings, or after erasing everything: do not land back there.
    if (exit === 'add' || exit === 'explore') router.navigate('/');
    if (exit !== 'explore') router.push(EXIT_ROUTES[exit], { withAnchor: true });
  }, 350);
}

export function Onboarding() {
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const window = cabinWindow(width, height);

  const open = useSharedValue(0);
  const openAtTouch = useSharedValue(0);
  const through = useSharedValue(0);
  const page = useSharedValue(0);
  const runningClock = useClock();
  const clock = useDerivedValue(() => (reducedMotion ? 0 : runningClock.get()));
  const [aboard, setAboard] = useState(false);
  const [current, setCurrent] = useState(0);
  const scroll = useAnimatedRef<Animated.ScrollView>();

  // The closed blind twitches now and then, letting a line of light through.
  useEffect(() => {
    if (reducedMotion) return;
    const lift = { duration: 420, easing: Easing.out(Easing.cubic) };
    open.set(withDelay(900, withRepeat(withSequence(withTiming(0.075, lift), withSpring(0, { damping: 9, stiffness: 160 }), withDelay(1500, withTiming(0, { duration: 1 }))), -1)));
  }, [open, reducedMotion]);

  const board = () => {
    hapticKnock();
    setAboard(true);
  };
  const goThrough = () => {
    'worklet';
    open.set(withSpring(1, { damping: 18, stiffness: 150 }));
    through.set(withDelay(260, withTiming(1, { duration: reducedMotion ? 1 : 1050, easing: Easing.inOut(Easing.cubic) })));
    scheduleOnRN(board);
  };

  const pull = usePanGesture({
    enabled: !aboard,
    onBegin: () => {
      openAtTouch.set(open.get());
      open.set(open.get());
    },
    onUpdate: (event) => {
      open.set(Math.max(0, Math.min(1, openAtTouch.get() - event.translationY / window.height)));
    },
    onDeactivate: (event) => {
      if (open.get() > OPEN_AT || event.velocityY < -700) goThrough();
      else open.set(withSpring(0, { damping: 13, stiffness: 170 }));
    },
  });

  // Ribs clicking past under the finger.
  useAnimatedReaction(
    () => Math.floor(open.get() * 8),
    (rib, previous) => {
      if (previous !== null && rib !== previous && (rib > 0 || previous > 1) && through.get() === 0) scheduleOnRN(hapticTick);
    },
  );
  useAnimatedReaction(
    () => Math.round(page.get()),
    (now, previous) => {
      if (previous === null || now === previous) return;
      scheduleOnRN(setCurrent, now);
      scheduleOnRN(hapticTick);
    },
  );

  const onScroll = useAnimatedScrollHandler((event) => {
    page.set(Math.max(0, Math.min(LAST_PAGE, event.contentOffset.x / width)));
  });
  const goTo = (index: number) => scroll.current?.scrollTo({ x: index * width, animated: !reducedMotion });

  const intro = useAnimatedStyle(() => ({ opacity: interpolate(Math.max(open.get(), through.get() * 2), [0.15, 0.75], [1, 0], Extrapolation.CLAMP) }));
  const deck = useAnimatedStyle(() => {
    const shown = interpolate(through.get(), [0.7, 1], [0, 1], Extrapolation.CLAMP);
    return { opacity: shown, transform: [{ translateY: (1 - shown) * 28 }] };
  });
  // The last page has its own buttons where "Continue" was.
  const controls = useAnimatedStyle(() => {
    const away = interpolate(page.get(), [LAST_PAGE - 0.7, LAST_PAGE - 0.15], [0, 1], Extrapolation.CLAMP);
    return { opacity: 1 - away, transform: [{ translateY: away * 24 }] };
  });
  const pilot = useAnimatedStyle(() => ({ transform: [{ translateX: (page.get() / LAST_PAGE) * TRACK_WIDTH - 9 }] }));
  const flown = useAnimatedStyle(() => ({ width: (page.get() / LAST_PAGE) * TRACK_WIDTH }));

  const bottom = Math.max(insets.bottom, spacing.lg) + spacing.sm;
  const art = height * 0.5;
  const pageStyle = [styles.page, { width, paddingBottom: bottom + 92 }];

  return (
    <View style={styles.root}>
      <Canvas style={StyleSheet.absoluteFill}>
        <Sky page={page} through={through} clock={clock} width={width} height={height} />
        <Cabin window={window} open={open} through={through} width={width} height={height} />
      </Canvas>

      {aboard ? (
        <Animated.View style={[StyleSheet.absoluteFill, deck]}>
          <Animated.ScrollView
            ref={scroll}
            horizontal
            pagingEnabled
            bounces={false}
            showsHorizontalScrollIndicator={false}
            onScroll={onScroll}
            scrollEventThrottle={16}
          >
            <View style={pageStyle}>
              <View style={[styles.lowArt, { height: art, paddingTop: insets.top }]}>
                <PreparedFlight shown={current === 0} />
              </View>
              <PageText title={t('onboarding.prepareTitle')} body={t('onboarding.prepareBody')} />
            </View>
            <View style={pageStyle}>
              <View style={[styles.lowArt, { height: art, paddingTop: insets.top }]}>
                <LiveDials page={page} />
              </View>
              <PageText title={t('onboarding.flyTitle')} body={t('onboarding.flyBody')} />
            </View>
            <View style={pageStyle}>
              <View style={[styles.globe, { height: art }]}>{current >= 1 ? <ExampleGlobe height={Math.min(art, width - 8)} /> : null}</View>
              <PageText title={t('onboarding.keepTitle')} body={t('onboarding.keepBody')} />
            </View>
            <View style={pageStyle}>
              <View style={[styles.lowArt, { height: art, paddingTop: insets.top }]}>
                {current >= 2 ? <InstanceTower shown={current === 3} height={Math.min(280, art - insets.top - spacing.xxl)} /> : null}
              </View>
              <PageText title={t('onboarding.instanceTitle')} body={t('onboarding.instanceBody')} />
              <Pressable accessibilityRole="button" testID="onboarding-instance" onPress={() => finish('instance')} hitSlop={8} style={styles.instance}>
                <Text maxFontSizeMultiplier={1.3} style={styles.exploreText}>
                  {t('onboarding.instanceConnect')}
                </Text>
                <Glyph ios="chevron.right" fallback="›" size={13} color="#FFFFFF" />
              </Pressable>
            </View>
            <View style={[styles.page, { width, paddingBottom: bottom }]}>
              <PageText title={t('onboarding.privateTitle')} body={t('onboarding.privateBody')} />
              <View style={styles.exits}>
                <Capsule label={t('onboarding.addFlight')} testID="onboarding-add" onPress={() => finish('add')} />
                <Capsule label={t('onboarding.importFlights')} quiet onPress={() => finish('import')} />
                <Pressable accessibilityRole="button" testID="onboarding-explore" onPress={() => finish('explore')} hitSlop={8} style={styles.explore}>
                  <Text maxFontSizeMultiplier={1.3} style={styles.exploreText}>
                    {t('onboarding.explore')}
                  </Text>
                </Pressable>
              </View>
            </View>
          </Animated.ScrollView>

          {current < LAST_PAGE ? (
            <Pressable accessibilityRole="button" testID="onboarding-skip" onPress={() => goTo(LAST_PAGE)} hitSlop={12} style={[styles.skip, { top: insets.top + spacing.sm }]}>
              <Text maxFontSizeMultiplier={1.3} style={styles.skipText}>
                {t('onboarding.skip')}
              </Text>
            </Pressable>
          ) : null}

          <Animated.View style={[styles.controls, { bottom }, controls]} pointerEvents={current === LAST_PAGE ? 'none' : 'box-none'}>
            <View
              style={styles.track}
              accessible
              accessibilityLabel={t('onboarding.progress', { page: current + 1, total: PAGES.length })}
            >
              <View style={styles.trackLine} />
              <Animated.View style={[styles.trackFlown, flown]} />
              <Animated.View style={[styles.pilot, pilot]}>
                <Glyph ios="airplane" fallback="✈" size={18} color="#FFFFFF" />
              </Animated.View>
            </View>
            <Capsule label={t('onboarding.next')} testID="onboarding-next" compact onPress={() => goTo(Math.min(LAST_PAGE, current + 1))} />
          </Animated.View>
        </Animated.View>
      ) : (
        <GestureDetector gesture={pull}>
          <View style={StyleSheet.absoluteFill}>
            <Animated.View style={[styles.intro, { top: window.y + window.height + 52, bottom }, intro]}>
              <View style={styles.introText}>
                <Text accessibilityRole="header" maxFontSizeMultiplier={1.25} style={[styles.introTitle]}>
                  {t('onboarding.seatTitle')}
                </Text>
                <Text maxFontSizeMultiplier={1.35} style={styles.introBody}>
                  {t('onboarding.seatBody')}
                </Text>
              </View>
              <Pressable accessibilityRole="button" testID="onboarding-open" onPress={goThrough} hitSlop={10} style={({ pressed }) => [styles.lift, { opacity: pressed ? 0.6 : 1 }]}>
                <Glyph ios="chevron.up" fallback="⌃" size={16} color="#FFFFFF" />
                <Text maxFontSizeMultiplier={1.3} style={styles.liftText}>
                  {t('onboarding.lift')}
                </Text>
              </Pressable>
            </Animated.View>
          </View>
        </GestureDetector>
      )}
    </View>
  );
}

function Capsule({ label, onPress, quiet, compact, testID }: { label: string; onPress: () => void; quiet?: boolean; compact?: boolean; testID?: string }) {
  const scale = useSharedValue(1);
  const pressed = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <Pressable
      accessibilityRole="button"
      testID={testID}
      onPress={onPress}
      onPressIn={() => scale.set(withSpring(0.96, { damping: 20, stiffness: 400 }))}
      onPressOut={() => scale.set(withSpring(1, { damping: 12, stiffness: 300 }))}
    >
      <Animated.View style={[styles.capsule, compact ? styles.capsuleCompact : null, quiet ? styles.capsuleQuiet : null, pressed]}>
        <Text maxFontSizeMultiplier={1.3} style={[styles.capsuleText, quiet ? styles.capsuleTextQuiet : null]}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#1A2236' },
  intro: { position: 'absolute', left: spacing.xl, right: spacing.xl, justifyContent: 'space-between' },
  introText: { gap: spacing.sm },
  introTitle: { fontFamily: ROUNDED, fontSize: 34, lineHeight: 38, fontWeight: '800', letterSpacing: -0.4, color: '#FFFFFF', textAlign: 'center' },
  introBody: { alignSelf: 'center', maxWidth: 300, fontSize: 17, lineHeight: 24, color: '#FFFFFFC8', textAlign: 'center' },
  lift: { alignSelf: 'center', alignItems: 'center', gap: spacing.xs, padding: spacing.sm },
  liftText: { fontSize: 17, fontWeight: '600', color: '#FFFFFF' },
  page: { height: '100%', justifyContent: 'flex-end', paddingHorizontal: spacing.xl },
  lowArt: { justifyContent: 'flex-end', paddingBottom: spacing.xxl },
  globe: { justifyContent: 'center', marginHorizontal: -spacing.xl + 4, marginBottom: spacing.lg },
  exits: { gap: 10, marginTop: spacing.xl },
  explore: { alignSelf: 'center', paddingVertical: spacing.sm },
  instance: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2, alignSelf: 'flex-start', paddingTop: spacing.md },
  exploreText: { fontSize: 17, fontWeight: '600', color: '#FFFFFF' },
  skip: { position: 'absolute', right: spacing.lg, borderRadius: 18, borderCurve: 'continuous', backgroundColor: '#2A123380', paddingHorizontal: 14, paddingVertical: 7 },
  skipText: { fontSize: 15, fontWeight: '600', color: '#FFFFFF' },
  controls: { position: 'absolute', left: spacing.xl, right: spacing.xl, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  track: { width: TRACK_WIDTH + 18, height: 24, justifyContent: 'center' },
  trackLine: { width: TRACK_WIDTH, height: 3, borderRadius: 2, backgroundColor: '#FFFFFF45' },
  trackFlown: { position: 'absolute', height: 3, borderRadius: 2, backgroundColor: '#FFFFFF' },
  pilot: { position: 'absolute' },
  capsule: { minHeight: 54, borderRadius: 27, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', paddingHorizontal: spacing.xl },
  capsuleCompact: { minWidth: 148 },
  capsuleQuiet: { backgroundColor: '#FFFFFF2B' },
  capsuleText: { fontSize: 17, fontWeight: '700', color: '#2A1233' },
  capsuleTextQuiet: { color: '#FFFFFF' },
});
