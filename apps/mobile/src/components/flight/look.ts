/** How a flight looks from its status: progress phase, status label and time colours. */
import type { FlightStatusReport } from '@planar/shared';
import type { TFunction } from 'i18next';
import { Platform } from 'react-native';
import { daysFromToday } from './use-flight-status';

export type Tone = 'onTime' | 'early' | 'slight' | 'late' | 'cancelled' | 'unknown' | 'air';
export type Phase = 'before' | 'enRoute' | 'done';

/** Green when early or on time, orange from 1 to 15 min late, red beyond 15 min. */
export const LATE_AFTER_MIN = 15;

export function isTroubled(r: FlightStatusReport): boolean {
  return r.status === 'cancelled' || r.status === 'diverted' || r.mayBeCancelled;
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

/** The provider's status as one coloured word: "On time", "Delayed", "Cancelled"… */
export function statusSummary(r: FlightStatusReport, t: TFunction): { tone: Tone; label: string } {
  if (r.mayBeCancelled) return { tone: 'late', label: t('status.mayBeCancelled') };
  const label = t(`status.values.${r.status}`);
  switch (r.status) {
    case 'cancelled':
    case 'diverted':
      return { tone: 'cancelled', label };
    case 'departed':
    case 'airborne':
      return { tone: 'air', label };
    case 'landed':
    case 'arrived':
      return { tone: timeTone(r, r.arrivalDelayMinutes), label };
    case 'unknown':
      return { tone: 'unknown', label };
    case 'delayed':
      return { tone: r.delayMinutes == null ? 'late' : timeTone(r, r.delayMinutes), label };
    default:
      return { tone: timeTone(r, r.delayMinutes), label };
  }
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
