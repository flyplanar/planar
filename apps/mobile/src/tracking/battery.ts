import { getBatterySnapshot } from '@planar/planar-sensors';
import { recordBatterySample } from '@/db/tracks';

const SAMPLE_INTERVAL_MS = 5 * 60_000;
const lastSampledAt = new Map<string, number>();

/** Saves a coarse local battery reading at the start, every five minutes, and at stop. */
export async function sampleBattery(trackId: string, force = false): Promise<void> {
  const now = Date.now();
  const previous = lastSampledAt.get(trackId);
  if (!force && previous !== undefined && now - previous < SAMPLE_INTERVAL_MS) return;
  const snapshot = await getBatterySnapshot();
  if (!snapshot) return;
  await recordBatterySample(trackId, { t: now, level: snapshot.level, charging: snapshot.charging });
  lastSampledAt.set(trackId, now);
}

export function forgetBatteryTrack(trackId: string): void {
  lastSampledAt.delete(trackId);
}
