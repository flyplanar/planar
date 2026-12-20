import { initialGate, type GateState } from '@planar/flight-engine';
import type { TrackPoint } from '@planar/shared';
import { create } from 'zustand';

export type TrackingStatus = 'idle' | 'starting' | 'tracking' | 'error';

/** Points kept in memory for drawing; the full track lives in SQLite. */
export const MAX_POINTS_IN_MEMORY = 20_000;

interface TrackingState {
  status: TrackingStatus;
  error: string | null;
  trackId: string | null;
  points: TrackPoint[];
  last: TrackPoint | null;
  rejected: number;
  /** Plausibility gate carried across location batches. */
  gate: GateState;
  /** Latest barometer reading (hPa), whether or not a track is running. */
  pressureHpa: number | null;
  pressureAt: number | null;
}

export const useTracking = create<TrackingState>()(() => ({
  status: 'idle',
  error: null,
  trackId: null,
  points: [],
  last: null,
  rejected: 0,
  gate: initialGate(),
  pressureHpa: null,
  pressureAt: null,
}));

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
