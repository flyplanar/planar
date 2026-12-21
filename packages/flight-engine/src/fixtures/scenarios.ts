/** Deterministic flight traces shared by the engine's end-to-end regression tests. */
import {
  distanceM,
  initialBearingDeg,
  interpolateGreatCircle,
  type LatLon,
  type TrackPoint,
} from '@planar/shared';
import { simulateFlight, type SimulationProfile } from '../simulate.ts';
import { toTrackPoint } from '../sample.ts';

export const FIXTURE_EPOCH_MS = 1_800_000_000_000;

export interface FlightFixture {
  name: string;
  departure: LatLon;
  arrival: LatLon;
  profile?: Partial<SimulationProfile>;
}

/** Ordinary long-haul trace covering taxi, takeoff, climb, cruise, descent and landing. */
export const longHaulFixture: FlightFixture = {
  name: 'CDG–JFK',
  departure: { lat: 49.0097, lon: 2.5479 },
  arrival: { lat: 40.6413, lon: -73.7781 },
  profile: { depElevationM: 120, arrElevationM: 13 },
};

/** A long ocean crossing whose great-circle route passes from +179° to −179°. */
export const datelineFixture: FlightFixture = {
  name: 'Santiago–Auckland dateline crossing',
  departure: { lat: -33.393, lon: -70.7858 },
  arrival: { lat: -37.0082, lon: 174.7917 },
};

/** Arctic route between northern Canada and Siberia; the great circle arches over the pole. */
export const polarFixture: FlightFixture = {
  name: 'Arctic polar crossing',
  departure: { lat: 70, lon: -150 },
  arrival: { lat: 70, lon: 10 },
};

export interface FlightTraceOptions {
  fromS?: number;
  toS?: number;
  everyS?: number;
  startMs?: number;
}

/** Sample a physical flight profile at a fixed interval, including its exact end point. */
export function flightTrace(fixture: FlightFixture, options: FlightTraceOptions = {}): TrackPoint[] {
  const sim = simulateFlight(fixture.departure, fixture.arrival, fixture.profile);
  const fromS = Math.max(0, options.fromS ?? 0);
  const toS = Math.min(sim.durationS, options.toS ?? sim.durationS);
  const everyS = options.everyS ?? 5;
  const startMs = options.startMs ?? FIXTURE_EPOCH_MS;
  if (!(everyS > 0) || toS < fromS) throw new RangeError('flight trace interval is invalid');
  const times: number[] = [];
  for (let t = fromS; t <= toS; t += everyS) times.push(t);
  if (times.length === 0 || times[times.length - 1] !== toS) times.push(toS);
  return times.map((t) => toTrackPoint(sim.at(t, startMs)));
}

export interface TurnFixture {
  route: readonly LatLon[];
  speedMps: number;
  everyS: number;
}

/** A three-leg cruise trace with a deliberate 90° turn and consistent position/speed. */
export const turnFixture: TurnFixture = {
  route: [
    { lat: 40, lon: -5 },
    { lat: 41, lon: -5 },
    { lat: 41, lon: -4 },
  ],
  speedMps: 230,
  everyS: 5,
};

export function turningTrace(fixture: TurnFixture = turnFixture, startMs = FIXTURE_EPOCH_MS): TrackPoint[] {
  const legs = fixture.route.slice(1).map((to, i) => {
    const from = fixture.route[i]!;
    return { from, to, startM: 0, distanceM: distanceM(from, to), bearing: initialBearingDeg(from, to) };
  });
  let cumulativeM = 0;
  for (const leg of legs) {
    leg.startM = cumulativeM;
    cumulativeM += leg.distanceM;
  }
  const durationS = cumulativeM / fixture.speedMps;
  const trace: TrackPoint[] = [];
  for (let t = 0; t <= durationS; t += fixture.everyS) {
    const alongM = Math.min(cumulativeM, t * fixture.speedMps);
    const leg = legs.find((candidate) => alongM <= candidate.startM + candidate.distanceM) ?? legs[legs.length - 1]!;
    const fraction = Math.max(0, Math.min(1, (alongM - leg.startM) / leg.distanceM));
    const pos = interpolateGreatCircle(leg.from, leg.to, fraction);
    trace.push(toTrackPoint({
      timestamp: startMs + Math.round(t * 1000),
      coords: {
        latitude: pos.lat,
        longitude: pos.lon,
        altitude: 10_000,
        altitudeAccuracy: 10,
        accuracy: 10,
        speed: fixture.speedMps,
        heading: leg.bearing,
      },
    }));
  }
  return trace;
}

