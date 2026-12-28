import { DEFAULT_AIRPORT_MARGIN_MIN, publicHttpsEndpointOrNull, type AeroDataBoxGateway, type AltitudeUnit, type SpeedUnit, type StatusProviderId, type VerticalSpeedUnit } from '@planar/shared';
import { Storage } from 'expo-sqlite/kv-store';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { relayOrigin } from '@/friends/protocol';
import { moveStat, type StatId, type StatPlace, type StatPlaces } from '@/logbook/stats-list';

interface SettingsState {
  speedUnit: SpeedUnit;
  altitudeUnit: AltitudeUnit;
  verticalSpeedUnit: VerticalSpeedUnit;
  setSpeedUnit: (u: SpeedUnit) => void;
  setAltitudeUnit: (u: AltitudeUnit) => void;
  setVerticalSpeedUnit: (u: VerticalSpeedUnit) => void;
  /** Offline data host (see @planar/shared data.ts); null = the project's default. */
  dataBaseUrl: string | null;
  setDataBaseUrl: (url: string | null) => void;
  /** Overpass interpreter used to download OpenStreetMap airport plans; null = public default. */
  overpassUrl: string | null;
  setOverpassUrl: (url: string | null) => void;
  /** Relay of the next invitations to friends; null = the project's own. Each share keeps the relay it started on. */
  relayUrl: string | null;
  setRelayUrl: (url: string | null) => void;
  /** Download a flight's offline maps as soon as it is added, and retry in the background. */
  autoPrepare: boolean;
  setAutoPrepare: (on: boolean) => void;
  /** Refresh the Android next-flight widget with the system's background task scheduler. */
  widgetBackgroundUpdates: boolean;
  setWidgetBackgroundUpdates: (on: boolean) => void;
  /** Upload flight rows and completed real tracks to the selected Planar instance. */
  autoInstanceBackup: boolean;
  setAutoInstanceBackup: (on: boolean) => void;
  /** Only download automatically on Wi-Fi (or another unmetered network). */
  wifiOnly: boolean;
  setWifiOnly: (on: boolean) => void;
  /** Flight-status provider the user has a key for (each key is in the secure store). */
  statusProvider: StatusProviderId;
  setStatusProvider: (p: StatusProviderId) => void;
  /** Look up the real times and path of past flights with the user's key. */
  completeFlights: boolean;
  setCompleteFlights: (on: boolean) => void;
  /** Gateway of the user's AeroDataBox key (the key itself is in the secure store). */
  statusGateway: AeroDataBoxGateway;
  setStatusGateway: (g: AeroDataBoxGateway) => void;
  /** In-flight screen layout: instrument display or map. */
  inflightView: 'pfd' | 'map';
  setInflightView: (v: 'pfd' | 'map') => void;
  /** Fewer GNSS fixes in stable cruise and while parked, to save battery (J2). */
  adaptiveSampling: boolean;
  setAdaptiveSampling: (on: boolean) => void;
  /** Keep the raw GNSS and barometer readings of real flights on the phone (engine tuning, J1e). */
  recordRaw: boolean;
  setRecordRaw: (on: boolean) => void;
  /** Show bundled airline logos beside flight numbers. */
  showAirlineLogos: boolean;
  setShowAirlineLogos: (on: boolean) => void;
  /** Look up photos of the aircraft on Planespotters.net, which then receives their registrations. */
  showAircraftPhotos: boolean;
  setShowAircraftPhotos: (on: boolean) => void;
  /** Reminders the evening before and the morning of a flight. */
  notifyReminders: boolean;
  setNotifyReminders: (on: boolean) => void;
  /** Delay, gate or cancellation of the user's flights, told by the instance when there is one. */
  notifyChanges: boolean;
  setNotifyChanges: (on: boolean) => void;
  /** Landing of friends' flights, planned on the phone. */
  notifyFriends: boolean;
  setNotifyFriends: (on: boolean) => void;
  /** Live Activity of a friend's flight (iOS). */
  friendActivity: boolean;
  setFriendActivity: (on: boolean) => void;
  /** A friend on the same flight or in the same airport, found on the phone. */
  notifyEncounters: boolean;
  setNotifyEncounters: (on: boolean) => void;
  /** Minutes to reach each airport the user leaves from, by ident. They give the time to leave. */
  travelTimes: Record<string, number>;
  setTravelTime: (airport: string, minutes: number | null) => void;
  /** Minutes to be at the airport before the departure. */
  airportMargin: number;
  setAirportMargin: (minutes: number) => void;
  /** Stats of the logbook the user moved from their default place (see logbook/stats-list.ts). */
  statPlaces: StatPlaces;
  setStatPlace: (id: StatId, place: StatPlace) => void;
  /** The first-launch introduction has been seen (or skipped). */
  onboardingDone: boolean;
  setOnboardingDone: (done: boolean) => void;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      // Aviation units by default: knots, feet and feet per minute.
      speedUnit: 'kt',
      altitudeUnit: 'ft',
      verticalSpeedUnit: 'fpm',
      setSpeedUnit: (speedUnit) => set({ speedUnit }),
      setAltitudeUnit: (altitudeUnit) => set({ altitudeUnit }),
      setVerticalSpeedUnit: (verticalSpeedUnit) => set({ verticalSpeedUnit }),
      dataBaseUrl: null,
      setDataBaseUrl: (url) => set({ dataBaseUrl: publicHttpsEndpointOrNull(url) }),
      overpassUrl: null,
      setOverpassUrl: (url) => set({ overpassUrl: publicHttpsEndpointOrNull(url) }),
      relayUrl: null,
      setRelayUrl: (url) => set({ relayUrl: url && relayOrigin(url, __DEV__) }),
      autoPrepare: true,
      setAutoPrepare: (autoPrepare) => set({ autoPrepare }),
      widgetBackgroundUpdates: false,
      setWidgetBackgroundUpdates: (widgetBackgroundUpdates) => set({ widgetBackgroundUpdates }),
      autoInstanceBackup: true,
      setAutoInstanceBackup: (autoInstanceBackup) => set({ autoInstanceBackup }),
      wifiOnly: true,
      setWifiOnly: (wifiOnly) => set({ wifiOnly }),
      statusProvider: 'aerodatabox',
      setStatusProvider: (statusProvider) => set({ statusProvider }),
      completeFlights: true,
      setCompleteFlights: (completeFlights) => set({ completeFlights }),
      statusGateway: 'rapidapi',
      setStatusGateway: (statusGateway) => set({ statusGateway }),
      inflightView: 'pfd',
      setInflightView: (inflightView) => set({ inflightView }),
      adaptiveSampling: true,
      setAdaptiveSampling: (adaptiveSampling) => set({ adaptiveSampling }),
      recordRaw: false,
      setRecordRaw: (recordRaw) => set({ recordRaw }),
      showAirlineLogos: true,
      setShowAirlineLogos: (showAirlineLogos) => set({ showAirlineLogos }),
      showAircraftPhotos: false,
      setShowAircraftPhotos: (showAircraftPhotos) => set({ showAircraftPhotos }),
      notifyReminders: true,
      setNotifyReminders: (notifyReminders) => set({ notifyReminders }),
      notifyChanges: true,
      setNotifyChanges: (notifyChanges) => set({ notifyChanges }),
      notifyFriends: true,
      setNotifyFriends: (notifyFriends) => set({ notifyFriends }),
      friendActivity: true,
      setFriendActivity: (friendActivity) => set({ friendActivity }),
      notifyEncounters: true,
      setNotifyEncounters: (notifyEncounters) => set({ notifyEncounters }),
      travelTimes: {},
      setTravelTime: (airport, minutes) =>
        set(({ travelTimes: { [airport]: _, ...others } }) => ({ travelTimes: minutes === null ? others : { ...others, [airport]: minutes } })),
      airportMargin: DEFAULT_AIRPORT_MARGIN_MIN,
      setAirportMargin: (airportMargin) => set({ airportMargin }),
      statPlaces: {},
      setStatPlace: (id, place) => set(({ statPlaces }) => ({ statPlaces: moveStat(statPlaces, id, place) })),
      onboardingDone: false,
      setOnboardingDone: (onboardingDone) => set({ onboardingDone }),
    }),
    {
      name: 'planar.settings',
      version: 1,
      // Synchronous storage: the settings are hydrated as soon as the store is created, so the
      // background tasks (headless launch) and the first render never see the defaults.
      storage: createJSONStorage(() => ({
        getItem: (key) => Storage.getItemSync(key),
        setItem: (key, value) => Storage.setItemSync(key, value),
        removeItem: (key) => void Storage.removeItemSync(key),
      })),
      // Addresses were once saved unchecked: drop the ones that cannot work.
      merge: (stored, current) => {
        const saved = (stored ?? {}) as Partial<SettingsState>;
        return {
          ...current,
          ...saved,
          dataBaseUrl: publicHttpsEndpointOrNull(saved.dataBaseUrl),
          overpassUrl: publicHttpsEndpointOrNull(saved.overpassUrl),
          relayUrl: typeof saved.relayUrl === 'string' ? relayOrigin(saved.relayUrl, __DEV__) : null,
        };
      },
      partialize: ({ speedUnit, altitudeUnit, verticalSpeedUnit, dataBaseUrl, overpassUrl, relayUrl, autoPrepare, widgetBackgroundUpdates, autoInstanceBackup, wifiOnly, statusProvider, completeFlights, statusGateway, inflightView, adaptiveSampling, recordRaw, showAirlineLogos, showAircraftPhotos, notifyReminders, notifyChanges, notifyFriends, friendActivity, notifyEncounters, travelTimes, airportMargin, statPlaces, onboardingDone }) => ({
        speedUnit,
        altitudeUnit,
        verticalSpeedUnit,
        dataBaseUrl,
        overpassUrl,
        relayUrl,
        autoPrepare,
        widgetBackgroundUpdates,
        autoInstanceBackup,
        wifiOnly,
        statusProvider,
        completeFlights,
        statusGateway,
        inflightView,
        adaptiveSampling,
        recordRaw,
        showAirlineLogos,
        showAircraftPhotos,
        notifyReminders,
        notifyChanges,
        notifyFriends,
        friendActivity,
        notifyEncounters,
        travelTimes,
        airportMargin,
        statPlaces,
        onboardingDone,
      }),
    },
  ),
);

/** Back to a first launch: every preference at its default, the introduction included. */
export function resetSettingsToDefaults(): void {
  // The initial state is the one before anything was read back from storage.
  useSettings.setState(useSettings.getInitialState(), true);
}
