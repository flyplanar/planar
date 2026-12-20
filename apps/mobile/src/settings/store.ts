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
    }),
    {
      name: 'planar.settings',
      version: 1,
      storage: createJSONStorage(() => Storage),
      partialize: ({ speedUnit, altitudeUnit, dataBaseUrl }) => ({ speedUnit, altitudeUnit, dataBaseUrl }),
    },
  ),
);
