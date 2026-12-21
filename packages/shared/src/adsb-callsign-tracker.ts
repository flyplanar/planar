import { ADSB_CORRELATION_MAX_AGE_SECONDS, type IncomingAircraft } from './adsb-position.ts';

/** Wait before trying every alias again after adsb.lol had none of them; it caps requests per IP. */
export const CALLSIGN_MISS_RETRY_MS = 5 * 60_000;

export interface FlightCallsignTrackerOptions {
  /**
   * Exact ICAO callsign lookup, usually behind a short response cache. Resolves to null only when
   * adsb.lol has no position for that callsign; transport and rate-limit errors must reject.
   */
  load(callsign: string): Promise<IncomingAircraft | null>;
  now?: () => number;
  missRetryMs?: number;
}

export interface FlightCallsignTracker {
  /**
   * Position of the aircraft flying `key` (carrier + number). `candidates` lists the possible ICAO
   * callsigns and is only called when the callsign that matched last time has to be found again.
   */
  lookup(key: string, candidates: () => Promise<string[]>): Promise<IncomingAircraft | null>;
}

/**
 * Whether adsb.lol described the position as recent when it answered. The time the response then
 * spends in a cache is deliberately ignored: screens age the position themselves from `fetchedAt`.
 */
export function isRecentAsReceived(aircraft: IncomingAircraft): boolean {
  return (aircraft.positionAgeSeconds ?? 0) <= ADSB_CORRELATION_MAX_AGE_SECONDS;
}

/**
 * Finds which of a flight's possible ICAO callsigns adsb.lol is tracking, then sticks to it.
 * A callsign is dropped, and a miss recorded, only when adsb.lol actually returns no position:
 * an old cached copy or a failed request keeps the current choice.
 */
export function createFlightCallsignTracker(options: FlightCallsignTrackerOptions): FlightCallsignTracker {
  const now = options.now ?? Date.now;
  const missRetryMs = options.missRetryMs ?? CALLSIGN_MISS_RETRY_MS;
  const selected = new Map<string, string>();
  const retryAfter = new Map<string, number>();

  return {
    async lookup(key, candidates) {
      const current = selected.get(key);
      if (current) {
        const aircraft = await options.load(current);
        if (aircraft) return aircraft;
        selected.delete(key);
      }

      if ((retryAfter.get(key) ?? 0) > now()) return null;
      let fallback: { callsign: string; aircraft: IncomingAircraft } | null = null;
      for (const callsign of await candidates()) {
        if (callsign === current) continue;
        const aircraft = await options.load(callsign);
        if (!aircraft) continue;
        if (isRecentAsReceived(aircraft)) {
          fallback = { callsign, aircraft };
          break;
        }
        fallback ??= { callsign, aircraft };
      }

      if (!fallback) {
        retryAfter.set(key, now() + missRetryMs);
        return null;
      }
      selected.set(key, fallback.callsign);
      retryAfter.delete(key);
      return fallback.aircraft;
    },
  };
}
