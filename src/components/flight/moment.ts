/** The words and colours of where a flight stands (see `flightMoment`). Pure, no React Native. */
import type { FlightLegName, FlightMoment, FlightStatusReport } from '@planar/shared';
import type { SFSymbol } from 'expo-symbols';
import type { TFunction } from 'i18next';

export type PhaseTone = 'calm' | 'ground' | 'air' | 'done' | 'trouble';

/** Background and text of the phase box. */
export const phaseColor = {
  light: {
    calm: ['#E6EBF3', '#33415C'],
    ground: ['#FFEFD6', '#8A4200'],
    air: ['#E0EAFF', '#0050C8'],
    done: ['#D9F3EA', '#07664F'],
    trouble: ['#FDE3E6', '#B01528'],
  },
  dark: {
    calm: ['#182234', '#C3CEDF'],
    ground: ['#3A2A10', '#FFB547'],
    air: ['#1B2A4A', '#7FA8FF'],
    done: ['#0F3329', '#3EE0AE'],
    trouble: ['#3B1620', '#FF6B7A'],
  },
} as const satisfies Record<'light' | 'dark', Record<PhaseTone, readonly [string, string]>>;

/** "dans 25 min", "dans 1 h 05"; never "dans 0 min": what is about to happen is a minute away. */
export function inTime(at: number, now: number, t: TFunction): string {
  const minutes = Math.max(1, Math.ceil((at - now) / 60_000));
  if (minutes < 60) return t('flights.countdown.minutes', { minutes });
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? t('flights.countdown.hoursMinutes', { hours, minutes: String(rest).padStart(2, '0') }) : t('flights.countdown.hours', { hours });
}

/** What comes next, "Décolle dans 20 min"; null once its time has passed. */
export function nextStep(moment: FlightMoment, now: number, t: TFunction): string | null {
  if (moment.at === null || moment.at <= now || !moment.next) return null;
  return t(`phase.next.${moment.next}`, { when: inTime(moment.at, now, t) });
}

export interface PhaseText {
  tone: PhaseTone;
  icon: { ios: SFSymbol; fallback: string };
  title: string;
  detail: string | null;
}

/** One or two words, for a list. */
export function phaseName(moment: FlightMoment, leg: FlightLegName | null, t: TFunction): string {
  return moment.kind === 'airborne' && leg ? t(`phase.leg.${leg}`) : t(`phase.name.${moment.kind}`);
}

const ICONS = {
  gate: { ios: 'door.left.hand.open', fallback: '▯' },
  runway: { ios: 'road.lanes', fallback: '⇥' },
  climb: { ios: 'airplane.departure', fallback: '↗' },
  cruise: { ios: 'airplane', fallback: '✈' },
  descent: { ios: 'airplane.arrival', fallback: '↘' },
  done: { ios: 'checkmark.circle.fill', fallback: '✓' },
  clock: { ios: 'clock.fill', fallback: '◷' },
  trouble: { ios: 'exclamationmark.triangle.fill', fallback: '!' },
} as const satisfies Record<string, PhaseText['icon']>;

/** `countdown`: how far a departure still ahead is, in the words of the lists ("demain", "dans 3 j"). */
export function phaseText(
  moment: FlightMoment,
  { leg, city, countdown, report }: { leg: FlightLegName | null; city: string; countdown: string; report: Pick<FlightStatusReport, 'mayBeCancelled'> | null | undefined },
  now: number,
  t: TFunction,
): PhaseText {
  const next = nextStep(moment, now, t);
  const soon = moment.at !== null && moment.at - now < 3 * 3_600_000;
  switch (moment.kind) {
    case 'before':
      return {
        tone: report?.mayBeCancelled ? 'trouble' : 'calm',
        icon: soon ? ICONS.gate : ICONS.clock,
        title: soon && next ? next : t('phase.departure', { when: countdown }),
        detail: report?.mayBeCancelled ? t('status.mayBeCancelled') : null,
      };
    case 'boarding':
      return { tone: 'ground', icon: ICONS.gate, title: t('phase.name.boarding'), detail: next };
    case 'awaiting':
      return { tone: 'ground', icon: ICONS.clock, title: t('phase.name.awaiting'), detail: t('phase.awaiting') };
    case 'taxi':
      return { tone: 'ground', icon: ICONS.runway, title: t('phase.taxi'), detail: next };
    case 'departed':
      return { tone: 'air', icon: ICONS.climb, title: t('phase.name.departed'), detail: next };
    case 'airborne':
      return { tone: 'air', icon: ICONS[leg ?? 'cruise'], title: phaseName(moment, leg, t), detail: next };
    case 'assumed':
    case 'assumedLanded':
      return { tone: 'calm', icon: moment.kind === 'assumed' ? ICONS.cruise : ICONS.done, title: t(`phase.name.${moment.kind}`), detail: t('phase.bySchedule') };
    case 'landed':
      return { tone: 'done', icon: ICONS.descent, title: t('phase.name.landed'), detail: t('phase.taxiIn') };
    case 'arrived': {
      const minutes = moment.at === null ? null : Math.floor((now - moment.at) / 60_000);
      return {
        tone: 'done',
        icon: ICONS.done,
        title: t('phase.arrivedAt', { city }),
        detail: minutes === null || minutes < 0 || minutes >= 120 ? null : minutes < 1 ? t('incoming.justSeen') : t('incoming.minutesAgo', { count: minutes }),
      };
    }
    case 'cancelled':
    case 'diverted':
      return { tone: 'trouble', icon: ICONS.trouble, title: t(`phase.${moment.kind}`), detail: null };
  }
}

/** "T1" for a plain number; anything longer already says what it is. */
export const terminalPlate = (terminal: string): string => (/^\d{1,2}[A-Z]?$/i.test(terminal) ? `T${terminal.toUpperCase()}` : terminal);
