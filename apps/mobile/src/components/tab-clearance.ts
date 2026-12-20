import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Height of the floating native tab bar above the bottom safe area. */
const TAB_BAR_HEIGHT = 96;

/**
 * Bottom padding for scrolling content under the floating tab bar: without it the last buttons
 * stay hidden behind the bar (automatic content insets do not account for it here).
 */
export function useTabBarClearance(): { paddingBottom: number } {
  const { bottom } = useSafeAreaInsets();
  return { paddingBottom: bottom + TAB_BAR_HEIGHT };
}
