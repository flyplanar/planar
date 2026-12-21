/**
 * Replay of a raw recording (J1e): the fixes the OS gave during a real flight go back through
 * the real pipeline (gate, phases, store, database) via the simulator's player, so engine
 * changes can be judged against real flights on the ground. The result is a new track marked
 * simulated; the original track and its recording are left untouched.
 */
import { parseRawRecording, type RecordedLocationLine, type RecordedPressure } from '@planar/shared';
import type { RawLocation } from '@planar/flight-engine';
import { rawFileFor } from './recorder';
import { startSource, type SimulationSource } from './simulator';
import { useTracking } from './store';

export type ReplayResult = 'started' | 'busy' | 'empty' | 'missing';

/** Index of the first fix whose offset is strictly greater than `s` (offsets are sorted). */
function firstAfter(offsets: readonly number[], s: number): number {
  let lo = 0;
  let hi = offsets.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (offsets[mid]! <= s) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Plays recorded fixes at their recorded pace. Timestamps are shifted so the replayed track
 * starts now: it is a new track, and its points must agree with its start and end times.
 * Every other field is passed as recorded, iOS "-1 = invalid" values included, since that is
 * exactly what the engine has to cope with.
 */
export function recordingSource(locations: readonly RecordedLocationLine[], pressures: readonly RecordedPressure[] = []): SimulationSource {
  const sorted = [...locations].sort((a, b) => a.location.timestamp - b.location.timestamp);
  const pressureSamples = [...pressures].sort((a, b) => a.t - b.t);
  const pressureTimes = pressureSamples.map((p) => p.t);
  const t0 = sorted[0]?.location.timestamp ?? 0;
  const offsets = sorted.map((l) => (l.location.timestamp - t0) / 1000);
  const pressureAt = (receivedAt: number): number | null => {
    const i = firstAfter(pressureTimes, receivedAt) - 1;
    const sample = pressureSamples[i];
    return sample && receivedAt - sample.t < 10_000 ? sample.hPa : null;
  };
  const shift = (line: RecordedLocationLine, startMs: number): RawLocation => {
    const location = line.location;
    return { ...location, timestamp: startMs + (location.timestamp - t0), pressureHpa: pressureAt(line.receivedAt) };
  };
  return {
    durationS: offsets[offsets.length - 1] ?? 0,
    first: (startMs) => sorted.slice(0, firstAfter(offsets, 0)).map((line) => shift(line, startMs)),
    between: (fromS, toS, startMs) => sorted.slice(firstAfter(offsets, fromS), firstAfter(offsets, toS)).map((line) => shift(line, startMs)),
  };
}

/**
 * Replay the raw recording of `trackId` at `speedup` (×1, ×10, ×60). Throws when the file
 * cannot be read or parsed (RawRecordingError); otherwise says why nothing started.
 */
export async function startReplay(trackId: string, flightId: string | null, speedup: number): Promise<ReplayResult> {
  const { status } = useTracking.getState();
  if (status === 'tracking' || status === 'starting') return 'busy';
  const file = rawFileFor(trackId);
  if (!file.exists) return 'missing';
  const { locations, pressures } = parseRawRecording(await file.text());
  if (!locations.length) return 'empty';
  if (await startSource(recordingSource(locations, pressures), flightId, speedup)) return 'started';
  const after = useTracking.getState();
  if (after.status === 'error') throw new Error(after.error ?? 'replay');
  return 'busy';
}
