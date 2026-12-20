import type { AltitudeUnit, SpeedUnit } from '@planar/shared';
import { Storage } from 'expo-sqlite/kv-store';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

interface SettingsState {
  speedUnit: SpeedUnit;
  altitudeUnit: AltitudeUnit;
  setSpeedUnit: (u: SpeedUnit) => void;
  setAltitudeUnit: (u: AltitudeUnit) => void;
  /** Offline data host (see @planar/shared data.ts); null = the project's default. */
  dataBaseUrl: string | null;
  setDataBaseUrl: (url: string | null) => void;
  /** Download a flight's offline maps as soon as it is added, and retry in the background. */
  autoPrepare: boolean;
  setAutoPrepare: (on: boolean) => void;
  /** Only download automatically on Wi-Fi (or another unmetered network). */
  wifiOnly: boolean;
  setWifiOnly: (on: boolean) => void;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      speedUnit: 'kmh',
      altitudeUnit: 'm',
      setSpeedUnit: (speedUnit) => set({ speedUnit }),
      setAltitudeUnit: (altitudeUnit) => set({ altitudeUnit }),
      dataBaseUrl: null,
      setDataBaseUrl: (url) => set({ dataBaseUrl: url?.trim() ? url.trim() : null }),
      autoPrepare: true,
      setAutoPrepare: (autoPrepare) => set({ autoPrepare }),
      wifiOnly: true,
      setWifiOnly: (wifiOnly) => set({ wifiOnly }),
    }),
    {
      name: 'planar.settings',
      version: 1,
      storage: createJSONStorage(() => Storage),
      partialize: ({ speedUnit, altitudeUnit, dataBaseUrl, autoPrepare, wifiOnly }) => ({
        speedUnit,
        altitudeUnit,
        dataBaseUrl,
        autoPrepare,
        wifiOnly,
      }),
    },
  ),
);
