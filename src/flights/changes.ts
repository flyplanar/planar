/** What is worth telling the traveller between two answers about the same flight. Pure, no React Native. */
import type { FlightStatusReport } from '@planar/shared';

/** What was last announced: delays in minutes, gate and terminal. Kept with the report, so that a delay growing little by little is told too. */
export interface Told {
  departure: number;
  arrival: number;
  gate?: string;
  terminal?: string;
}

export type StoredReport = FlightStatusReport & { told?: Told };

export type FlightChange =
  | { kind: 'delay' | 'onTime'; end: 'departure' | 'arrival'; minutes: number; time: string | null }
  | { kind: 'gate' | 'terminal'; value: string }
  | { kind: 'diverted' };

/** Providers move their estimates by a few minutes all the time. */
const WORTH_TELLING_MIN = 10;

const late = (minutes: number | null) => Math.max(0, Math.round(minutes ?? 0));

export function flightChanges(previous: StoredReport | null, next: FlightStatusReport): { changes: FlightChange[]; told: Told } {
  const { gate, terminal } = next.departure;
  const place = { ...(gate ? { gate } : {}), ...(terminal ? { terminal } : {}) };
  const now: Told = { departure: late(next.delayMinutes), arrival: late(next.arrivalDelayMinutes) };
  if (!previous) return { changes: [], told: { ...now, ...place } };
  const told: Told = { ...(previous.told ?? { departure: late(previous.delayMinutes), arrival: late(previous.arrivalDelayMinutes) }) };
  // Cancellations are told on their own, and nothing changes for the traveller after landing.
  if (['cancelled', 'unknown', 'landed', 'arrived'].includes(next.status)) return { changes: [], told };

  const changes: FlightChange[] = [];
  if (next.status === 'diverted' && previous.status !== 'diverted') changes.push({ kind: 'diverted' });
  const flying = next.status === 'departed' || next.status === 'airborne' || next.status === 'diverted';
  const end = flying ? 'arrival' : 'departure';
  const known = (flying ? next.arrivalDelayMinutes : next.delayMinutes) !== null;
  if (known && Math.abs(now[end] - told[end]) >= WORTH_TELLING_MIN) {
    const { estimatedLocal, scheduledLocal } = next[end];
    changes.push({ kind: now[end] < WORTH_TELLING_MIN ? 'onTime' : 'delay', end, minutes: now[end], time: estimatedLocal ?? scheduledLocal });
    told[end] = now[end];
  }
  if (!flying) {
    // A gate withdrawn for a while is not news, nor is the same one coming back; the one that replaces it is.
    if (terminal && terminal !== (told.terminal ?? previous.departure.terminal)) changes.push({ kind: 'terminal', value: terminal });
    if (gate && gate !== (told.gate ?? previous.departure.gate)) changes.push({ kind: 'gate', value: gate });
    Object.assign(told, place);
  }
  return { changes, told };
}
