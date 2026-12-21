/** How a flight looks from its status: hero gradient, progress phase and time colours. */
import type { FlightStatusReport } from '@planar/shared';
import { Platform } from 'react-native';
import type { GradientName } from '@/theme/brand';
import { daysFromToday } from './use-flight-status';

export type Tone = 'onTime' | 'early' | 'slight' | 'late' | 'cancelled' | 'unknown' | 'air';
export type Phase = 'before' | 'enRoute' | 'done';

/** Green when early or on time, orange from 1 to 15 min late, red beyond 15 min. */
export const LATE_AFTER_MIN = 15;

export function isTroubled(r: FlightStatusReport): boolean {
  return r.status === 'cancelled' || r.status === 'diverted' || r.mayBeCancelled;
}

export function heroGradient(r: FlightStatusReport | null | undefined): GradientName {
  if (!r) return 'sunset';
  if (isTroubled(r)) return 'dusk';
  if (r.status === 'departed' || r.status === 'airborne' || r.status === 'landed' || r.status === 'arrived') return 'lagoon';
  if ((r.delayMinutes ?? 0) > LATE_AFTER_MIN || (r.status === 'delayed' && r.delayMinutes == null)) return 'dusk';
  return 'sunset';
}

export function phaseOf(r: FlightStatusReport | null | undefined, departureDate: string): Phase {
  if (r) {
    if (r.status === 'departed' || r.status === 'airborne' || r.status === 'diverted') return 'enRoute';
    if (r.status === 'landed' || r.status === 'arrived') return 'done';
    return 'before';
  }
  return daysFromToday(departureDate) < 0 ? 'done' : 'before';
}

export function timeTone(r: FlightStatusReport, delay: number | null | undefined): Tone {
  if (r.status === 'cancelled') return 'cancelled';
  if (delay == null) return r.status === 'unknown' ? 'unknown' : 'onTime';
  if (delay > LATE_AFTER_MIN) return 'late';
  if (delay >= 1) return 'slight';
  if (delay < 0) return 'early';
  return 'onTime';
}

/** Rounded system face for the big playful numbers (iOS); the default face elsewhere. */
export const roundedFace = Platform.select({ ios: 'ui-rounded', default: undefined });

/** "#RRGGBB" + alpha (0–1) → "#RRGGBBAA". */
export function withAlpha(hex: string, alpha: number): string {
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${hex.slice(0, 7)}${a}`;
}
