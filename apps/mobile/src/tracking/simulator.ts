/**
 * Simulation mode (J1e): replays a synthetic flight along the route into the normal tracking
 * pipeline (gate, store, database), at ×1 to ×60, to test the In flight screen on the ground.
 * Runs in the foreground only (a JS timer); the track is saved with source "simulated".
 */
import { initialGate, initialPhaseState, simulateFlight, type SimulatedFlight } from '@planar/flight-engine';
import * as Crypto from 'expo-crypto';
import { createTrack, endTrack } from '@/db/tracks';
import type { FlightRow } from '@/db/flights';
import { useTracking } from './store';
import { drainLocations, handleLocations, markTrackingStopped } from './task';

export const SPEEDUPS = [1, 10, 60] as const;

let timer: ReturnType<typeof setInterval> | null = null;
let sim: SimulatedFlight | null = null;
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
  const fixes = [];
  // One fix per simulated second, at most 120 per tick to keep batches small.
  const step = Math.max(1, (target - simT) / 120);
  for (let t = simT + step; t <= target + 1e-6; t += step) fixes.push(sim.at(t, startMs));
  simT = target;
  if (fixes.length) void handleLocations(fixes, { simulated: true });
  if (simT >= sim.durationS) void stopSimulation();
}

export async function startSimulation(flight: FlightRow): Promise<void> {
  const state = useTracking.getState();
  if (state.status === 'tracking' || state.status === 'starting') return;
  // Claim the start synchronously: a second tap during the await below is ignored.
  useTracking.setState({ status: 'starting', error: null });
  sim = simulateFlight({ lat: flight.dep_lat, lon: flight.dep_lon }, { lat: flight.arr_lat, lon: flight.arr_lon });
  simT = 0;
  startMs = Date.now();
  lastTick = startMs;
  const id = Crypto.randomUUID();
  try {
    await createTrack(id, startMs, flight.id, true);
  } catch (e) {
    sim = null;
    useTracking.setState({ status: 'error', error: e instanceof Error ? e.message : String(e) });
    return;
  }
  useTracking.setState({
    status: 'tracking',
    mode: 'simulation',
    flightId: flight.id,
    trackId: id,
    points: [],
    last: null,
    rejected: 0,
    error: null,
    gate: initialGate(),
    phaseState: initialPhaseState(),
  });
  void handleLocations([sim.at(0, startMs)], { simulated: true });
  if (timer) clearInterval(timer);
  timer = setInterval(tick, 1000);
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
  useTracking.setState({
    status: 'idle',
    mode: null,
    trackId: null,
    flightId: null,
    gate: initialGate(),
    phaseState: initialPhaseState(),
  });
  if (trackId) await endTrack(trackId, endedAt);
}

export function cycleSpeedup(): void {
  const { speedup } = useTracking.getState();
  const i = SPEEDUPS.indexOf(speedup as (typeof SPEEDUPS)[number]);
  useTracking.setState({ speedup: SPEEDUPS[(i + 1) % SPEEDUPS.length] });
}
