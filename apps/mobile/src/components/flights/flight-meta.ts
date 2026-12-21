import type { FlightStatusReport } from '@planar/shared';
import type { TFunction } from 'i18next';
import type { FlightRow } from '@/db/flights';
import type { statusColor } from '@/theme/brand';
import { LATE_AFTER_MIN } from '@/components/flight/look';

export type StatusTone = keyof (typeof statusColor)['light'];

/** "AF 1234", or null for a flight saved without a number. */
export const flightNumber = (f: FlightRow) => (f.carrier && f.number ? `${f.carrier} ${f.number}` : null);

/** Calendar days from today to a "YYYY-MM-DD" date (0 = today, negative = past). */
export function daysUntil(date: string, now: Date): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000);
}

/** Best known departure instant from a stored status report (estimate first), in ms, or null. */
export function departureInstant(report: FlightStatusReport | null | undefined): number | null {
  const iso = report?.departure.gateTime.estimated ?? report?.departure.gateTime.scheduled ?? null;
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Friendly countdown: "dans 5 h 20" when the provider gave a time, else by calendar day
 * ("aujourd’hui", "demain", "dans 3 j", "dans 4 mois").
 */
export function countdownLabel(flight: FlightRow, report: FlightStatusReport | null | undefined, now: Date, t: TFunction): string {
  const at = departureInstant(report);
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

/** Colour family and label of a stored status, or null when nothing is known. */
export function statusBadge(report: FlightStatusReport | null | undefined, t: TFunction): { tone: StatusTone; label: string } | null {
  if (!report) return null;
  if (report.mayBeCancelled) return { tone: 'late', label: t('status.mayBeCancelled') };
  const label = t(`status.values.${report.status}`);
  const delay = report.delayMinutes ?? 0;
  switch (report.status) {
    case 'cancelled':
    case 'diverted':
      return { tone: 'cancelled', label };
    case 'delayed':
      return { tone: delay > LATE_AFTER_MIN || !report.delayMinutes ? 'late' : 'slight', label };
    case 'departed':
    case 'airborne':
      return { tone: 'air', label };
    case 'unknown':
      return { tone: 'unknown', label };
    default:
      if (delay >= 1)
        return {
          tone: delay > LATE_AFTER_MIN ? 'late' : 'slight',
          label: t('flights.delayed', { minutes: delay }),
        };
      if (delay < 0)
        return {
          tone: 'early',
          label: t('flights.early', { minutes: -delay }),
        };
      return { tone: 'onTime', label };
  }
}

/** Black or white ink, whichever reads best on a flat colour ("#RRGGBB"). */
export function inkOn(hex: string): string {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const lum = 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
  // Contrast against white (1.05 / (L + 0.05)) vs. against near-black ((L + 0.05) / 0.056).
  return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.056 ? '#FFFFFF' : '#0B1220';
}

/** "#RRGGBB" + alpha (0–1) as "#RRGGBBAA". */
export const withAlpha = (hex: string, alpha: number) =>
  `${hex}${Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, '0')}`;
