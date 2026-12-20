/**
 * Barometer subscription, reference-counted: the in-flight screen and an active track can both
 * hold it. On Android, expo-sensors pauses listeners in the background — the native
 * foreground-service sensor module (J2) will cover screen-off recording.
 */
import { Barometer } from 'expo-sensors';
import { useTracking } from './store';

let users = 0;
let subscription: { remove(): void } | null = null;

export async function acquireBarometer(): Promise<() => void> {
  users++;
  if (!subscription && (await Barometer.isAvailableAsync())) {
    Barometer.setUpdateInterval(1000);
    subscription = Barometer.addListener(({ pressure }) => {
      if (Number.isFinite(pressure) && pressure > 0) {
        useTracking.setState({ pressureHpa: pressure, pressureAt: Date.now() });
      }
    });
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    users--;
    if (users <= 0) {
      users = 0;
      subscription?.remove();
      subscription = null;
    }
  };
}
