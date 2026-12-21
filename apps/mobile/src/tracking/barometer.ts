/**
 * Barometer subscription, reference-counted: the in-flight screen and an active track can both
 * hold it. On Android, expo-sensors pauses listeners in the background — the native
 * foreground-service sensor module (J2) will cover screen-off recording.
 */
import { Barometer } from 'expo-sensors';
import { recordPressure } from './recorder';
import { useTracking } from './store';

let users = 0;
let subscription: { remove(): void } | null = null;
/** Single in-flight setup, so overlapping acquires never add two listeners. */
let setup: Promise<void> | null = null;

function subscribe(): Promise<void> {
  setup ??= (async () => {
    try {
      const available = await Barometer.isAvailableAsync();
      // Every user may have released while we were waiting.
      if (!available || users === 0 || subscription) return;
      Barometer.setUpdateInterval(1000);
      subscription = Barometer.addListener(({ pressure }) => {
        if (Number.isFinite(pressure) && pressure > 0) {
          const at = Date.now();
          useTracking.setState({ pressureHpa: pressure, pressureAt: at });
          recordPressure(pressure, at);
        }
      });
    } finally {
      setup = null;
    }
  })();
  return setup;
}

export async function acquireBarometer(): Promise<() => void> {
  users++;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    users = Math.max(0, users - 1);
    if (users === 0) {
      subscription?.remove();
      subscription = null;
    }
  };
  try {
    await subscribe();
  } catch {
    // No barometer reading is not fatal: the cabin readouts just stay empty.
  }
  return release;
}
