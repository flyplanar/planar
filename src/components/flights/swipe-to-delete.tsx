import { useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { Extrapolation, interpolate, useAnimatedReaction, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { confirmFlightDeletion } from '@/flights/confirm-delete';
import { hapticTick } from '@/haptics';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { Glyph } from './glyph';

const BUTTON_WIDTH = 76;
const ACTION_WIDTH = BUTTON_WIDTH + spacing.sm;
/** Let go past this share of the screen and the question comes up without touching the button. */
const FULL_SWIPE = 0.55;

/** The row left open, closed when another one opens: only one at a time, as in system lists. */
let openRow: SwipeableMethods | null = null;

/** Swipe a card to the left to reveal "delete", or all the way to delete it at once; both ask first. */
export function SwipeToDelete({ children, onDelete }: { children: ReactNode; onDelete: () => void }) {
  const { t } = useTranslation();
  const row = useRef<SwipeableMethods>(null);
  const far = useRef(false);

  const setFar = (now: boolean) => {
    if (now) hapticTick();
    far.current = now;
  };
  const ask = () => confirmFlightDeletion(t, { onDelete, onCancel: () => row.current?.close() });

  return (
    <ReanimatedSwipeable
      ref={row}
      friction={1}
      overshootFriction={1}
      rightThreshold={ACTION_WIDTH / 2}
      dragOffsetFromRight={-16}
      containerStyle={styles.container}
      onSwipeableWillOpen={() => {
        if (openRow !== row.current) openRow?.close();
        openRow = row.current;
        if (far.current) ask();
      }}
      onSwipeableWillClose={() => {
        if (openRow === row.current) openRow = null;
      }}
      renderRightActions={(_progress, translation) => <DeleteAction translation={translation} onFar={setFar} onPress={ask} />}
    >
      {children}
    </ReanimatedSwipeable>
  );
}

function DeleteAction({ translation, onFar, onPress }: { translation: SharedValue<number>; onFar: (far: boolean) => void; onPress: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const limit = -width * FULL_SWIPE;
  useAnimatedReaction(
    () => translation.get() < limit,
    (now, before) => {
      if (before !== null && now !== before) scheduleOnRN(onFar, now);
    },
  );
  // Stretches with the card once it is pulled further than the button.
  const button = useAnimatedStyle(() => ({
    width: Math.max(BUTTON_WIDTH, -translation.get() - spacing.sm),
    opacity: interpolate(-translation.get(), [0, ACTION_WIDTH * 0.6], [0, 1], Extrapolation.CLAMP),
  }));
  return (
    <Animated.View style={styles.action}>
      <Animated.View style={[styles.button, { backgroundColor: colors.danger }, button]}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('flights.delete')} testID="flight-swipe-delete" onPress={onPress} style={styles.touch}>
          <Glyph ios="trash.fill" fallback="✕" size={22} color="#FFFFFF" />
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // The card is as wide as the list: clipping would only cut its shadow and border.
  container: { overflow: 'visible' },
  action: { width: ACTION_WIDTH, alignItems: 'flex-end' },
  button: { position: 'absolute', top: 0, bottom: 0, right: 0, borderRadius: radius.lg, borderCurve: 'continuous', overflow: 'hidden' },
  touch: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
