/** One entry point for the status of the day, whatever provider the user has a key for. */
import { fetchAeroDataBoxStatus, type AeroDataBoxGateway, type FlightStatusReport, type StatusFetch } from './aerodatabox.ts';
import { fetchAirLabsStatus } from './airlabs.ts';
import { fetchFlightAwareStatus } from './flightaware.ts';
import { fetchPlanarInstanceStatus } from './instance.ts';
import type { StatusProviderId } from './status-provider.ts';

export interface StatusQuery {
  key: string;
  flightNumber: string;
  /** Local departure date, "YYYY-MM-DD". */
  date: string;
  from?: string | null;
  to?: string | null;
  /** AeroDataBox only: where the key comes from. */
  gateway?: AeroDataBoxGateway;
  /** Base URL for the self-hosted Planar instance. */
  instanceUrl?: string;
  now?: number;
}

export function fetchFlightStatus(provider: StatusProviderId, query: StatusQuery, get: StatusFetch): Promise<FlightStatusReport | null> {
  switch (provider) {
    case 'flightaware':
      return fetchFlightAwareStatus(query, get);
    case 'airlabs':
      return fetchAirLabsStatus(query, get);
    case 'aerodatabox':
      return fetchAeroDataBoxStatus({ ...query, gateway: query.gateway ?? 'rapidapi' }, get);
    case 'instance':
      return fetchPlanarInstanceStatus(query, get);
  }
}
