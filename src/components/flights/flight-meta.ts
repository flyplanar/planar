import { departureInstantOf, flightMoment, formatDuration, type FlightLegName, type FlightMoment, type FlightStatusReport } from '@planar/shared';
import type { TFunction } from 'i18next';
import type { FlightRow } from '@/db/flights';
import type { statusColor } from '@/theme/brand';
import { LATE_AFTER_MIN } from '../flight/look.ts';
import { inTime, nextStep, phaseName } from '../flight/moment.ts';

export type StatusTone = keyof (typeof statusColor)['light'];

/** Calendar days from today to a "YYYY-MM-DD" date (0 = today, negative = past). */
export function daysUntil(date: string, now: Date): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000);
}


/**
 * Friendly countdown: "dans 5 h 20" when the provider gave a time, else by calendar day
 * ("aujourd’hui", "demain", "dans 3 j", "dans 4 mois").
 */
export function countdownLabel(flight: FlightRow, report: FlightStatusReport | null | undefined, now: Date, t: TFunction): string {
  const at = departureInstantOf(flight, report);
  if (at !== null && daysUntil(flight.departure_date, now) <= 1) {
    const left = at - now.getTime();
    // Past its time without news, a flight is about to leave: only its provider can say it has left.
    if (left <= 0) return t('flights.countdown.imminent');
    if (left < 24 * 60 * 60_000) return inTime(at, now.getTime(), t);
  }
  const days = daysUntil(flight.departure_date, now);
  if (days <= 0) return t('flights.countdown.today');
  if (days === 1) return t('flights.countdown.tomorrow');
  if (days < 60) return t('flights.countdown.days', { count: days });
  return t('flights.countdown.months', { count: Math.round(days / 30.44) });
}

/** Green on time or early, orange from 1 to 15 min late, red beyond (null delay = on time). */
export function delayTone(delay: number | null | undefined): StatusTone {
  if (delay == null || delay === 0) return 'onTime';
  if (delay < 0) return 'early';
  return delay > LATE_AFTER_MIN ? 'late' : 'slight';
}

/** What a flight card says about a flight: one coherent state, never two that disagree. */
export interface FlightState {
  /** Coloured status, or null when the countdown says it all (a plain scheduled flight). */
  status: { tone: StatusTone; label: string } | null;
  /** Time left before the next step: the departure, then the take-off or the landing when it is known. */
  countdown: string | null;
}

/**
 * Derives a single state from the stored status, the clock and, when there is one, the live position.
 * A stored report can be hours old: `flightMoment` says what is still true of it.
 */
export function flightState(
  flight: FlightRow,
  report: FlightStatusReport | null | undefined,
  now: Date,
  t: TFunction,
  moment: FlightMoment = flightMoment(flight, report, now.getTime()),
  leg: FlightLegName | null = null,
): FlightState {
  const next = nextStep(moment, now.getTime(), t);
  const label = phaseName(moment, leg, t);
  switch (moment.kind) {
    case 'cancelled':
    case 'diverted':
      return { status: { tone: 'cancelled', label }, countdown: null };
    case 'awaiting':
      return { status: { tone: 'slight', label }, countdown: null };
    case 'taxi':
      return { status: { tone: 'slight', label }, countdown: next };
    case 'departed':
    case 'airborne':
    case 'assumed':
    case 'assumedLanded':
      return { status: { tone: 'air', label }, countdown: next };
    case 'landed':
    case 'arrived':
      return { status: { tone: delayTone(report?.arrivalDelayMinutes), label }, countdown: null };
    default:
      break;
  }
  const countdown = countdownLabel(flight, report, now, t);
  if (!report) return { status: null, countdown };
  if (report.mayBeCancelled) return { status: { tone: 'late', label: t('status.mayBeCancelled') }, countdown };
  const delay = report.delayMinutes;
  if (delay != null && delay >= 1) return { status: { tone: delayTone(delay), label: t('flights.delayed', { delay: formatDuration(delay) }) }, countdown };
  if (delay != null && delay < 0) return { status: { tone: 'early', label: t('flights.early', { delay: formatDuration(-delay) }) }, countdown };
  switch (report.status) {
    case 'delayed':
      return { status: { tone: 'late', label: t('status.values.delayed') }, countdown };
    case 'boarding':
      return { status: { tone: 'air', label }, countdown };
    case 'on_time':
      return { status: { tone: 'onTime', label: t('status.values.on_time') }, countdown };
    default:
      // "scheduled" or "unknown": the countdown alone reads better than a grey word beside it.
      return { status: null, countdown };
  }
}

/** "#RRGGBB" + alpha (0–1) as "#RRGGBBAA". */
export const withAlpha = (hex: string, alpha: number) =>
  `${hex}${Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, '0')}`;
