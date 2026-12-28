/**
 * Where the aircraft of a flight under way is, for the sheet, the cards and the map. The position
 * always comes from the source of the status: FlightAware for its own flights, which bills each
 * answer, public ADS-B (adsb.lol) for the others. Kept in memory only.
 */
import {
  allowsOtherLiveSources,
  arrivalInstant,
  fetchFlightAwarePosition,
  fetchPlanarInstancePosition,
  flightMoment,
  hasLanded,
  isOnItsWay,
  legOf,
  type AircraftPosition,
  type FlightStatusReport,
  type LivePosition,
} from '@planar/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { endsOf } from '@/components/flight/view';
import type { FlightRow } from '@/db/flights';
import { useSettings } from '@/settings/store';
import { findAircraft } from './current-aircraft';
import { statusQueryOf, withProvider } from './flight-status';

/** An open sheet follows its aircraft; public ADS-B answers are shared for 90 seconds anyway. */
const SHEET_MS = { adsb: 90_000, flightaware: 2 * 60_000 };
const FLEET_MS = 5 * 60_000;
/** Aircraft looked up for a list, at most: adsb.lol is a free service. */
const FLEET_SIZE = 4;
/** A flight that should have landed is looked for this long. */
const OVERDUE_LOOKUP_MS = 3 * 60 * 60_000;

interface Live {
  position: LivePosition;
  source: string;
}

const useLive = create<{ flights: Record<string, Live>; askedAt: Record<string, number> }>()(() => ({ flights: {}, askedAt: {} }));

export const useLiveAircraft = (flightId: string | null | undefined): Live | null => useLive((s) => (flightId ? (s.flights[flightId] ?? null) : null));
export const useLiveFleet = (): Record<string, Live> => useLive((s) => s.flights);
export const lastLivePosition = (flightId: string): LivePosition | null => useLive.getState().flights[flightId]?.position ?? null;
export const clearLiveAircraft = (): void => useLive.setState({ flights: {}, askedAt: {} });

const fromFlightAware = (at: AircraftPosition | null): LivePosition | null => at && { ...at, onGround: false, leg: at.leg ?? null };

async function locate(flight: FlightRow, report: FlightStatusReport): Promise<Live | null> {
  if (!allowsOtherLiveSources(report)) {
    const chosen = useSettings.getState().statusProvider;
    const id = report.refs?.flight;
    if (!id || report.provider !== chosen) return null;
    const position = chosen === 'flightaware'
      ? await withProvider('flightaware', ({ key, get }) => fetchFlightAwarePosition(key, id, get))
      : await withProvider('instance', ({ key, instanceUrl, get }) => fetchPlanarInstancePosition({ key, instanceUrl, ...statusQueryOf(flight) }, get), { secondary: true });
    const live = fromFlightAware(position);
    return live && { position: live, source: 'FlightAware' };
  }
  const aircraft = await findAircraft(flight, report);
  if (!aircraft) return null;
  const position: LivePosition = {
    lat: aircraft.latitude,
    lon: aircraft.longitude,
    t: aircraft.fetchedAt - (aircraft.positionAgeSeconds ?? 0) * 1000,
    altitudeFt: aircraft.altitudeFt,
    groundSpeedKt: aircraft.groundSpeedKt,
    trackDeg: aircraft.trackDeg,
    onGround: aircraft.onGround ?? false,
    leg: aircraft.onGround ? null : legOf(aircraft.altitudeFt, aircraft.verticalRateFpm),
  };
  const { from, to } = endsOf(flight);
  return isOnItsWay(position, from, to) ? { position, source: 'adsb.lol' } : null;
}

/** Worth asking about: it has left, or should have. FlightAware is only asked about what it says is in the air. */
function isLocatable(flight: FlightRow, report: FlightStatusReport | null | undefined, now: number): report is FlightStatusReport {
  if (!report || !flight.carrier || !flight.number || flight.cancelled_at !== null) return false;
  const { kind } = flightMoment(flight, report, now);
  if (kind === 'airborne') return true;
  if (!allowsOtherLiveSources(report)) return false;
  if (kind !== 'assumedLanded') return kind === 'departed' || kind === 'assumed';
  // Overdue without news: it may still be on its way.
  const arrival = arrivalInstant(flight, report);
  return !hasLanded(report) && arrival !== null && now - arrival < OVERDUE_LOOKUP_MS;
}

async function refresh(flight: FlightRow, report: FlightStatusReport, interval: number): Promise<void> {
  const now = Date.now();
  if (now - (useLive.getState().askedAt[flight.id] ?? 0) < interval) return;
  useLive.setState((s) => ({ askedAt: { ...s.askedAt, [flight.id]: now } }));
  // A failure or an answer without a position keeps the last one, until it is too old to be shown.
  const live = await locate(flight, report).catch(() => null);
  if (live) useLive.setState((s) => ({ flights: { ...s.flights, [flight.id]: live } }));
}

const TICK_MS = 15_000;
/** Runs now and then regularly while the app is on screen. */
function whileActive(run: () => void): () => void {
  const tick = () => {
    if (AppState.currentState === 'active') run();
  };
  tick();
  const timer = setInterval(tick, TICK_MS);
  return () => clearInterval(timer);
}

/** Follows the aircraft of the open flight. */
export function useFollowAircraft(flight: FlightRow, report: FlightStatusReport | null | undefined): void {
  useEffect(
    () =>
      whileActive(() => {
        if (isLocatable(flight, report, Date.now())) void refresh(flight, report, allowsOtherLiveSources(report) ? SHEET_MS.adsb : SHEET_MS.flightaware);
      }),
    [flight, report],
  );
}

/** Follows the first flights of a list. Never with FlightAware, where each answer is billed. */
export function useFollowFleet(flights: readonly FlightRow[], reports: Record<string, FlightStatusReport> | undefined): void {
  useFocusEffect(
    useCallback(
      () =>
        whileActive(() => {
          const now = Date.now();
          const flying = flights.filter((flight) => isLocatable(flight, reports?.[flight.id], now) && allowsOtherLiveSources(reports?.[flight.id]));
          for (const flight of flying.slice(0, FLEET_SIZE)) void refresh(flight, reports![flight.id]!, FLEET_MS);
        }),
      [flights, reports],
    ),
  );
}
