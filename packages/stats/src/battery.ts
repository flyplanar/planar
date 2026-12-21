export interface BatterySample {
  t: number;
  level: number;
  charging: boolean;
}

const MAX_SAMPLE_GAP_MS = 15 * 60_000;
const MIN_OBSERVATION_MS = 10 * 60_000;

/** Estimated battery percentage points consumed per hour, excluding charging intervals. */
export function batteryDrainPerHour(samples: readonly BatterySample[]): number | null {
  const ordered = samples
    .filter((sample) => Number.isFinite(sample.t) && Number.isFinite(sample.level) && sample.level >= 0 && sample.level <= 1)
    .slice()
    .sort((a, b) => a.t - b.t);
  let elapsedMs = 0;
  let drainedFraction = 0;
  for (let index = 1; index < ordered.length; index++) {
    const previous = ordered[index - 1]!;
    const current = ordered[index]!;
    const duration = current.t - previous.t;
    if (duration <= 0 || duration > MAX_SAMPLE_GAP_MS || previous.charging || current.charging) continue;
    elapsedMs += duration;
    drainedFraction += Math.max(0, previous.level - current.level);
  }
  if (elapsedMs < MIN_OBSERVATION_MS) return null;
  return (drainedFraction * 100 * 3_600_000) / elapsedMs;
}
