import { formatDuration, arrivalInstant, departureInstantOf, isFlightOver, type FlightStatusReport } from '@planar/shared';
import type { TFunction } from 'i18next';
import type { FlightRow } from '@/db/flights';
import type { statusColor } from '@/theme/brand';
import { LATE_AFTER_MIN } from '../flight/look.ts';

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
    const minutes = Math.round((at - now.getTime()) / 60_000);
    if (minutes <= 0) return t('flights.countdown.departed');
    if (minutes < 60) return t('flights.countdown.minutes', { minutes });
    if (minutes < 24 * 60) {
      const hours = Math.floor(minutes / 60);
      const rest = minutes % 60;
      return rest
        ? t('flights.countdown.hoursMinutes', {
            hours,
            minutes: String(rest).padStart(2, '0'),
          })
        : t('flights.countdown.hours', { hours });
    }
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
  /** Time left before departure, only while the departure is still ahead. */
  countdown: string | null;
}

/** What the clock alone says of a flight: gone, landed, or null while its departure is still ahead. */
function passedState(flight: FlightRow, report: FlightStatusReport | null | undefined, now: Date, t: TFunction): FlightState | null {
  const departure = departureInstantOf(flight, report);
  // Without any time, a flight is over once its day has ended.
  if (departure === null ? daysUntil(flight.departure_date, now) >= 0 : departure > now.getTime()) return null;
  const arrival = arrivalInstant(flight, report);
  const landed = arrival === null ? daysUntil(flight.departure_date, now) < 0 : arrival <= now.getTime();
  return { status: { tone: 'air', label: t(landed ? 'flights.countdown.landed' : 'flights.countdown.departed') }, countdown: null };
}

/**
 * Derives a single state from the stored status and the clock. A stored report can be hours old:
 * once its departure time has passed, a pre-departure status ("scheduled", "delayed"…) is stale,
 * so the card says the flight has left instead of showing both "scheduled" and "departed".
 */
export function flightState(flight: FlightRow, report: FlightStatusReport | null | undefined, now: Date, t: TFunction): FlightState {
  if (!report) {
    // No provider status: the times saved with the flight still say whether it has left or landed.
    return passedState(flight, null, now, t) ?? { status: null, countdown: countdownLabel(flight, report, now, t) };
  }
  const label = t(`status.values.${report.status}`);
  switch (report.status) {
    case 'cancelled':
    case 'diverted':
      return { status: { tone: 'cancelled', label }, countdown: null };
    case 'departed':
    case 'airborne':
      // A report that was never closed does not keep a flight in the air for days.
      return { status: { tone: 'air', label: isFlightOver(flight, report, now) ? t('flights.countdown.landed') : label }, countdown: null };
    case 'landed':
    case 'arrived':
      return { status: { tone: delayTone(report.arrivalDelayMinutes), label }, countdown: null };
    default:
      break;
  }
  const passed = passedState(flight, report, now, t);
  if (passed) return passed;
  const countdown = countdownLabel(flight, report, now, t);
  if (report.mayBeCancelled) return { status: { tone: 'late', label: t('status.mayBeCancelled') }, countdown };
  const delay = report.delayMinutes;
  if (delay != null && delay >= 1) return { status: { tone: delayTone(delay), label: t('flights.delayed', { delay: formatDuration(delay) }) }, countdown };
  if (delay != null && delay < 0) return { status: { tone: 'early', label: t('flights.early', { delay: formatDuration(-delay) }) }, countdown };
  switch (report.status) {
    case 'delayed':
      return { status: { tone: 'late', label }, countdown };
    case 'boarding':
      return { status: { tone: 'air', label }, countdown };
    case 'on_time':
      return { status: { tone: 'onTime', label }, countdown };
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
