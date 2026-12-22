import { initialFilter, initialPhaseState, type FilterState, type PhaseState } from '@planar/flight-engine';
import type { TrackPoint } from '@planar/shared';
import { create } from 'zustand';

export type TrackingStatus = 'idle' | 'starting' | 'tracking' | 'error';

/** Points kept in memory for drawing; the full track lives in SQLite. */
export const MAX_POINTS_IN_MEMORY = 20_000;

interface TrackingState {
  status: TrackingStatus;
  /** What feeds the track: the phone's GNSS, or the simulator (J1e). */
  mode: 'gnss' | 'simulation' | null;
  /** Flight the track belongs to, if any. */
  flightId: string | null;
  /** Simulation speed-up (×1 = real time). */
  speedup: number;
  error: string | null;
  trackId: string | null;
  points: TrackPoint[];
  last: TrackPoint | null;
  rejected: number;
  /** Position, speed, altitude, and cabin-pressure filter carried across location batches. */
  filter: FilterState;
  /** Flight phase detector carried across location batches. */
  phaseState: PhaseState;
  /** Latest barometer reading (hPa), whether or not a track is running. */
  pressureHpa: number | null;
  pressureAt: number | null;
  satellitesInView: number | null;
  satellitesUsedInFix: number | null;
  meanCn0DbHz: number | null;
}

export const useTracking = create<TrackingState>()(() => ({
  status: 'idle',
  mode: null,
  flightId: null,
  speedup: 1,
  error: null,
  trackId: null,
  points: [],
  last: null,
  rejected: 0,
  filter: initialFilter(),
  phaseState: initialPhaseState(),
  pressureHpa: null,
  pressureAt: null,
  satellitesInView: null,
  satellitesUsedInFix: null,
  meanCn0DbHz: null,
}));

/** Forget in-memory locations once the corresponding local tracks have been deleted. */
export function resetTrackingMemory(): void {
  useTracking.setState({
    status: 'idle',
    mode: null,
    flightId: null,
    speedup: 1,
    error: null,
    trackId: null,
    points: [],
    last: null,
    rejected: 0,
    filter: initialFilter(),
    phaseState: initialPhaseState(),
    pressureHpa: null,
    pressureAt: null,
    satellitesInView: null,
    satellitesUsedInFix: null,
    meanCn0DbHz: null,
  });
}

export function pushPoints(points: readonly TrackPoint[]): void {
  if (!points.length) return;
  useTracking.setState((s) => {
    const merged = s.points.concat(points);
    return {
      points: merged.length > MAX_POINTS_IN_MEMORY ? merged.slice(-MAX_POINTS_IN_MEMORY) : merged,
      last: points[points.length - 1] ?? s.last,
    };
  });
}
