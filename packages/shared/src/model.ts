/**
 * Domain model shared by the mobile app and the backend.
 * All timestamps are ISO-8601 strings in UTC unless the name says otherwise.
 * Erasable-syntax only (no enums): this file runs directly under Node type stripping.
 */

export type IataAirportCode = string; // "CDG"
export type IcaoAirportCode = string; // "LFPG"

export interface Airport {
  icao: IcaoAirportCode;
  iata: IataAirportCode | null;
  name: string;
  city: string | null;
  countryCode: string; // ISO 3166-1 alpha-2
  lat: number;
  lon: number;
  elevationM: number | null;
  timezone: string | null; // IANA, e.g. "Europe/Paris"
}

export interface Aircraft {
  registration: string | null; // "F-GSQA"
  icaoType: string | null; // "B77W"
  modelName: string | null; // "Boeing 777-300ER"
  icao24: string | null; // ADS-B hex address
}

export const FLIGHT_STATUSES = [
  'scheduled',
  'on_time',
  'delayed',
  'boarding',
  'departed',
  'airborne',
  'landed',
  'arrived',
  'cancelled',
  'diverted',
  'unknown',
] as const;
export type FlightStatus = (typeof FLIGHT_STATUSES)[number];

/** Scheduled / estimated / actual time triple. */
export interface TimeTriple {
  scheduled: string | null;
  estimated: string | null;
  actual: string | null;
}

export interface FlightEndpoint {
  airport: IcaoAirportCode;
  terminal: string | null;
  gate: string | null;
  checkInDesk: string | null;
  baggageBelt: string | null; // arrival only
  gateTime: TimeTriple; // block (off/on blocks)
  runwayTime: TimeTriple; // takeoff / touchdown
}

/** One leg flown by one aircraft, as returned by the provider layer. */
export interface Flight {
  id: string; // stable local id (uuid)
  providerRef: string | null; // opaque id for the backend provider layer
  carrierIata: string | null; // "AF"
  carrierIcao: string | null; // "AFR"
  number: string; // "1234"
  /** Local calendar date of scheduled departure, "YYYY-MM-DD". */
  departureDate: string;
  status: FlightStatus;
  departure: FlightEndpoint;
  arrival: FlightEndpoint;
  aircraft: Aircraft | null;
  /** Previous leg of the same aircraft, if known ("where is my plane now?"). */
  inbound: { carrierIata: string | null; number: string; status: FlightStatus; departureDate: string } | null;
  delayMinutes: number | null;
  delayReason: string | null;
  updatedAt: string; // last time this state was confirmed by the source
  source: 'manual' | 'provider' | 'boarding_pass' | 'import';
}

/** A trip: one or more segments (connections). */
export interface Itinerary {
  id: string;
  name: string | null;
  segmentIds: string[]; // Flight ids, in order
}

/** Passenger-specific data attached to a flight. Stays on device. */
export interface FlightSegment {
  flightId: string;
  seat: string | null; // "23A"
  seatSide: 'window_left' | 'window_right' | 'middle' | 'aisle' | null;
  cabinClass: string | null;
  pnr: string | null; // never sent to the backend
}

/** Change history: one row each time the provider reports a different state. */
export interface FlightStatusSnapshot {
  flightId: string;
  observedAt: string;
  changes: { field: string; from: string | null; to: string | null }[];
}

export type FlightPhase =
  | 'parked'
  | 'taxi'
  | 'takeoff'
  | 'climb'
  | 'cruise'
  | 'descent'
  | 'approach'
  | 'landing'
  | 'unknown';

export interface TrackPoint {
  t: number; // epoch ms
  lat: number;
  lon: number;
  altGnssM: number | null; // WGS84 ellipsoidal height from expo-location coords.altitude
  /** Orthometric height above mean sea level when expo-location supplies mslAltitude. */
  altMslM?: number | null;
  groundSpeedMps: number | null;
  trackDeg: number | null; // course over ground
  verticalSpeedMps: number | null;
  pressureHpa: number | null; // cabin pressure
  horizontalAccuracyM: number | null;
  source: 'gnss' | 'estimated' | 'simulated' | 'imported';
  phase: FlightPhase;
}

export interface OfflinePack {
  flightId: string;
  corridorHalfWidthKm: number;
  maxZoom: number;
  estimatedBytes: number;
  downloadedBytes: number;
  state: 'pending' | 'downloading' | 'ready' | 'partial' | 'failed';
  components: {
    tiles: boolean;
    terrain: boolean;
    pois: boolean;
    sun: boolean;
  };
  updatedAt: string;
}

export interface NotificationPreference {
  flightId: string;
  gateChange: boolean;
  delay: boolean;
  boarding: boolean;
  cancellation: boolean;
  landing: boolean;
  baggageBelt: boolean;
}
