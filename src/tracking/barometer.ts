/**
 * Reference-counted barometer feed shared by the in-flight display and active tracking.
 * The local native module continues observing while Android's location foreground service is
 * active; expo-sensors remains the fallback for clients without the custom module.
 */
import { addPressureListener, isPressureAvailable } from '@planar/planar-sensors';
import { Barometer } from 'expo-sensors';
import { recordPressure } from './recorder';
import { useTracking } from './store';

let users = 0;
let subscription: { remove(): void } | null = null;
let setup: Promise<void> | null = null;

function receivePressure(pressureHpa: number): void {
  if (!Number.isFinite(pressureHpa) || pressureHpa <= 0) return;
  const at = Date.now();
  useTracking.setState({ pressureHpa, pressureAt: at });
  recordPressure(pressureHpa, at);
}

function subscribe(): Promise<void> {
  setup ??= (async () => {
    try {
      let nativeAvailable = false;
      try {
        nativeAvailable = await isPressureAvailable();
      } catch {
        nativeAvailable = false;
      }
      if (!nativeAvailable && users > 0) {
        const available = await Barometer.isAvailableAsync();
        if (available && users > 0 && !subscription) {
          Barometer.setUpdateInterval(1000);
          subscription = Barometer.addListener(({ pressure }) => receivePressure(pressure));
        }
        return;
      }
      if (nativeAvailable && users > 0 && !subscription) {
        subscription = addPressureListener(({ pressureHpa }) => receivePressure(pressureHpa));
      }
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
    // Missing sensor hardware is not fatal; the cabin readout remains empty.
  }
  return release;
}
