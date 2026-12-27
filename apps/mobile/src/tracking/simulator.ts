/**
 * Simulation mode (J1e): replays a synthetic flight along the route into the normal tracking
 * pipeline (gate, store, database), at ×1 to ×60, to test the In flight screen on the ground.
 * Runs in the foreground only (a JS timer); the track is saved with source "simulated".
 * The same player also replays recorded raw fixes (replay.ts) through a SimulationSource.
 */
import { initialFilter, initialPhaseState, simulateFlight, type RawLocation, type SimulatedFlight } from '@planar/flight-engine';
import * as Crypto from 'expo-crypto';
import { createTrack, endTrack } from '@/db/tracks';
import type { FlightRow } from '@/db/flights';
import { clearAndroidTrackingNotification } from './android-notification';
import { useTracking } from './store';
import { drainLocations, handleLocations, markTrackingStopped } from './task';
import { isDataResetInProgress } from './reset-guard';
import { t } from '@/i18n';

export const SPEEDUPS = [1, 10, 60] as const;

/** What the player feeds the pipeline: fixes over `durationS` simulated seconds. */
export interface SimulationSource {
  durationS: number;
  /** Fixes at the very start (t = 0), timestamped from `startMs`. */
  first(startMs: number): RawLocation[];
  /** Fixes in (fromS, toS], timestamped from `startMs`. */
  between(fromS: number, toS: number, startMs: number): RawLocation[];
}

/** The synthetic flight: one fix per simulated second, at most 120 per tick to keep batches small. */
function syntheticSource(flight: SimulatedFlight): SimulationSource {
  return {
    durationS: flight.durationS,
    first: (startMs) => [flight.at(0, startMs)],
    between(fromS, toS, startMs) {
      const fixes: RawLocation[] = [];
      const step = Math.max(1, (toS - fromS) / 120);
      for (let t = fromS + step; t <= toS + 1e-6; t += step) fixes.push(flight.at(t, startMs));
      return fixes;
    },
  };
}

let timer: ReturnType<typeof setInterval> | null = null;
let sim: SimulationSource | null = null;
/** Simulated seconds already emitted, and the real time of the last tick. */
let simT = 0;
let lastTick = 0;
let startMs = 0;

function tick(): void {
  if (!sim) return;
  const now = Date.now();
  const { speedup } = useTracking.getState();
  const target = Math.min(sim.durationS, simT + ((now - lastTick) / 1000) * speedup);
  lastTick = now;
  const fixes = sim.between(simT, target, startMs);
  simT = target;
  if (fixes.length) void handleLocations(fixes, { simulated: true });
  if (simT >= sim.durationS) void stopSimulation();
}

/**
 * Play a source into a new simulated track. Resolves to false when nothing was started (a
 * recording or simulation is already running, or the track could not be created).
 */
export async function startSource(source: SimulationSource, flightId: string | null, speedup?: number): Promise<boolean> {
  const state = useTracking.getState();
  if (state.status === 'tracking' || state.status === 'starting') return false;
  if (isDataResetInProgress()) {
    useTracking.setState({ error: t('inflight.resetInProgress') });
    return false;
  }
  // Claim the start synchronously: a second tap during the await below is ignored.
  useTracking.setState({ status: 'starting', error: null, ...(speedup === undefined ? {} : { speedup }) });
  sim = source;
  simT = 0;
  startMs = Date.now();
  lastTick = startMs;
  const id = Crypto.randomUUID();
  try {
    await createTrack(id, startMs, flightId, true);
  } catch (e) {
    sim = null;
    useTracking.setState({ status: 'error', error: e instanceof Error ? e.message : String(e) });
    return false;
  }
  useTracking.setState({
    status: 'tracking',
    mode: 'simulation',
    flightId,
    trackId: id,
    points: [],
    last: null,
    rejected: 0,
    error: null,
    filter: initialFilter(),
    phaseState: initialPhaseState(),
  });
  void handleLocations(source.first(startMs), { simulated: true });
  if (timer) clearInterval(timer);
  timer = setInterval(tick, 1000);
  return true;
}

export async function startSimulation(flight: FlightRow): Promise<void> {
  const state = useTracking.getState();
  if (state.status === 'tracking' || state.status === 'starting') return;
  const flightSim = simulateFlight({ lat: flight.dep_lat, lon: flight.dep_lon }, { lat: flight.arr_lat, lon: flight.arr_lon });
  await startSource(syntheticSource(flightSim), flight.id);
}

export async function stopSimulation(): Promise<void> {
  if (timer) clearInterval(timer);
  timer = null;
  const { trackId, mode } = useTracking.getState();
  if (mode !== 'simulation') return;
  const endedAt = sim ? startMs + Math.round(simT * 1000) : Date.now();
  sim = null;
  markTrackingStopped();
  await drainLocations();
  await clearAndroidTrackingNotification().catch(() => undefined);
  useTracking.setState({
    status: 'idle',
    mode: null,
    trackId: null,
    flightId: null,
    filter: initialFilter(),
    phaseState: initialPhaseState(),
  });
  if (trackId) await endTrack(trackId, endedAt);
}

export function cycleSpeedup(): void {
  const { speedup } = useTracking.getState();
  const i = SPEEDUPS.indexOf(speedup as (typeof SPEEDUPS)[number]);
  useTracking.setState({ speedup: SPEEDUPS[(i + 1) % SPEEDUPS.length] });
}
