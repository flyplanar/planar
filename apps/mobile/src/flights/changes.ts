/** What is worth telling the traveller between two answers about the same flight. Pure, no React Native. */
import type { FlightStatusReport } from '@planar/shared';

/** Delays last announced, in minutes. Kept with the report, so that a delay growing little by little is told too. */
export interface ToldDelays {
  departure: number;
  arrival: number;
}

export type StoredReport = FlightStatusReport & { told?: ToldDelays };

export type FlightChange =
  | { kind: 'delay' | 'onTime'; end: 'departure' | 'arrival'; minutes: number; time: string | null }
  | { kind: 'gate' | 'terminal'; value: string }
  | { kind: 'diverted' };

/** Providers move their estimates by a few minutes all the time. */
const WORTH_TELLING_MIN = 10;

const late = (minutes: number | null) => Math.max(0, Math.round(minutes ?? 0));

export function flightChanges(previous: StoredReport | null, next: FlightStatusReport): { changes: FlightChange[]; told: ToldDelays } {
  const now: ToldDelays = { departure: late(next.delayMinutes), arrival: late(next.arrivalDelayMinutes) };
  if (!previous) return { changes: [], told: now };
  const told = { ...(previous.told ?? { departure: late(previous.delayMinutes), arrival: late(previous.arrivalDelayMinutes) }) };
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
    // A gate withdrawn for a while is not news; the one that replaces it is.
    const { gate, terminal } = next.departure;
    if (terminal && terminal !== previous.departure.terminal) changes.push({ kind: 'terminal', value: terminal });
    if (gate && gate !== previous.departure.gate) changes.push({ kind: 'gate', value: gate });
  }
  return { changes, told };
}
