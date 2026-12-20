import type { AltitudeUnit, SpeedUnit } from '@planar/shared';
import { Storage } from 'expo-sqlite/kv-store';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

interface SettingsState {
  speedUnit: SpeedUnit;
  altitudeUnit: AltitudeUnit;
  setSpeedUnit: (u: SpeedUnit) => void;
  setAltitudeUnit: (u: AltitudeUnit) => void;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      speedUnit: 'kmh',
      altitudeUnit: 'm',
      setSpeedUnit: (speedUnit) => set({ speedUnit }),
      setAltitudeUnit: (altitudeUnit) => set({ altitudeUnit }),
    }),
    {
      name: 'planar.settings',
      version: 1,
      storage: createJSONStorage(() => Storage),
      partialize: ({ speedUnit, altitudeUnit }) => ({ speedUnit, altitudeUnit }),
    },
  ),
);
