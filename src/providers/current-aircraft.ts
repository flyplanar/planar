import { allowsOtherLiveSources, createFlightCallsignTracker, flightIcaoCallsigns, type FlightStatusReport, type IncomingAircraft, type JsonFetch } from '@planar/shared';
import { useNetworkState } from 'expo-network';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import type { FlightRow } from '@/db/flights';
import { getFlightStatus } from '@/db/flight-status';
import { requestWithTimeout } from '@/network/request';
import { loadTrackedAircraft } from './incoming-aircraft';

/** A status report older than a day may refer to a different aircraft assigned to the flight. */
const STATUS_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** Keep ADS-B queries sparse and share the 90-second in-memory provider cache. */
const REFRESH_MS = 90_000;
/** Airline aliases rarely change; resolve them at most once per day per flight number. */
const CALLSIGN_CACHE_MS = 24 * 60 * 60 * 1000;
const callsignCache = new Map<string, { expiresAt: number; values: string[] }>();
const callsignRequests = new Map<string, Promise<string[]>>();
let callsignTracker = createFlightCallsignTracker({ load: (callsign) => loadTrackedAircraft({ callsign }) });

/** Forget cached flight-number aliases; ADS-B positions are cleared by incoming-aircraft.ts. */
export function clearCurrentAircraftMemoryCache(): void {
  callsignCache.clear();
  callsignRequests.clear();
  callsignTracker = createFlightCallsignTracker({ load: (callsign) => loadTrackedAircraft({ callsign }) });
}

const getJson: JsonFetch = (url) =>
  requestWithTimeout(url, { headers: { Accept: 'application/json' } }, 15_000, async (response) => {
    // Read the body here: the deadline no longer applies once this callback returns.
    const text = await response.text();
    return { status: response.status, json: async () => JSON.parse(text) as unknown };
  });

/** Normalized `carrier + number` key of a flight, or null when either part is missing. */
function flightKey(carrier: string | null | undefined, number: string | null | undefined): string | null {
  const c = carrier?.trim().toUpperCase();
  const n = number?.trim().toUpperCase();
  return c && n ? `${c}${n}` : null;
}

/**
 * ICAO callsign from a status report's operator code and the local leg number. Imported flights
 * may keep spaces or leading zeros (`0012`) that ATC callsigns never carry; null when the result
 * is not a valid callsign, so the lookup falls back to the flight-number aliases.
 */
function operatorCallsign(operatorIcao: string, number: string | null): string | null {
  const leg = number?.replace(/\s+/g, '').toUpperCase().replace(/^0+(?=\d)/, '');
  if (!leg) return null;
  const callsign = `${operatorIcao.trim().toUpperCase()}${leg}`;
  return /^[A-Z0-9]{2,8}$/.test(callsign) ? callsign : null;
}

function callsignsForFlight(key: string): Promise<string[]> {
  const cached = callsignCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.values);
  const pending = callsignRequests.get(key);
  if (pending) return pending;

  const request = flightIcaoCallsigns(key, getJson)
    .then((values) => {
      callsignCache.set(key, { values, expiresAt: Date.now() + CALLSIGN_CACHE_MS });
      return values;
    })
    .finally(() => callsignRequests.delete(key));
  callsignRequests.set(key, request);
  return request;
}

function lookupByFlightNumber(key: string | null): Promise<IncomingAircraft | null> {
  if (!key) return Promise.resolve(null);
  return callsignTracker.lookup(key, () => callsignsForFlight(key));
}

/** The aircraft making a flight, from public ADS-B. Its provider must allow it (`allowsOtherLiveSources`). */
export async function findAircraft(flight: Pick<FlightRow, 'carrier' | 'number'>, report: FlightStatusReport | null): Promise<IncomingAircraft | null> {
  const recent = report && Date.now() - report.fetchedAt <= STATUS_MAX_AGE_MS ? report : null;
  const registration = recent?.aircraft?.registration ?? null;
  if (registration) return loadTrackedAircraft({ registration });
  // Some providers' `report.number` already contains an IATA prefix (e.g. U26806).
  // Pair their ICAO operator with the local leg number instead.
  const callsign = recent?.carrierIcao ? operatorCallsign(recent.carrierIcao, flight.number) : null;
  return callsign ? loadTrackedAircraft({ callsign }) : lookupByFlightNumber(flightKey(flight.carrier, flight.number));
}

export interface CurrentAircraftState {
  aircraft: IncomingAircraft | null;
  online: boolean;
  refreshing: boolean;
  error: boolean;
}

/** Poll the public ADS-B position only while a real flight track is visible and the phone has internet. */
export function useCurrentAircraft(flight: FlightRow | null, enabled: boolean): CurrentAircraftState {
  const network = useNetworkState();
  const online = network.isInternetReachable === true;
  const flightId = flight?.id ?? null;
  const flightNumber = flight?.number ?? null;
  const carrier = flight?.carrier ?? null;
  const [state, setState] = useState<CurrentAircraftState & { flightId: string | null }>({
    aircraft: null,
    online: false,
    refreshing: false,
    error: false,
    flightId: null,
  });

  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (!flightId || !enabled) {
        setState({ aircraft: null, online, refreshing: false, error: false, flightId });
        return () => {
          active = false;
        };
      }

      if (!online) {
        setState((previous) => ({
          aircraft: previous.flightId === flightId ? previous.aircraft : null,
          online,
          refreshing: false,
          error: false,
          flightId,
        }));
        return () => {
          active = false;
        };
      }

      const refresh = async () => {
        if (!active) return;
        setState((previous) => ({ ...previous, online, refreshing: true, error: false }));
        try {
          const report = await getFlightStatus(flightId);
          if (!active) return;
          // FlightAware status terms disallow this secondary position lookup.
          if (!allowsOtherLiveSources(report)) {
            setState({ aircraft: null, online, refreshing: false, error: false, flightId });
            return;
          }
          const aircraft = await findAircraft({ carrier, number: flightNumber }, report);
          if (active) setState({ aircraft, online, refreshing: false, error: false, flightId });
        } catch {
          if (active) setState((previous) => ({
            aircraft: previous.flightId === flightId ? previous.aircraft : null,
            online,
            refreshing: false,
            error: true,
            flightId,
          }));
        }
      };

      void refresh();
      const timer = setInterval(() => void refresh(), REFRESH_MS);
      return () => {
        active = false;
        clearInterval(timer);
      };
    }, [carrier, enabled, flightId, flightNumber, online]),
  );

  return { ...state, aircraft: state.flightId === flightId ? state.aircraft : null, online };
}
