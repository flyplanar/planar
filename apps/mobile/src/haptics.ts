/** System haptics. Silent on clients built before the native module was added. */
import { requireOptionalNativeModule } from 'expo';
import type * as ExpoHaptics from 'expo-haptics';

const haptics: typeof ExpoHaptics | null = requireOptionalNativeModule('ExpoHaptics')
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports -- importing it without its native side throws
    (require('expo-haptics') as typeof ExpoHaptics)
  : null;

/** A light tick, for steps passed while dragging. */
export const hapticTick = () => void haptics?.selectionAsync().catch(() => undefined);
/** A firm knock, when something locks into place. */
export const hapticKnock = () => void haptics?.impactAsync(haptics.ImpactFeedbackStyle.Rigid).catch(() => undefined);
