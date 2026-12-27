import { AIRPORT_MARGIN, formatDuration, leavePlan, localDateString, TRAVEL_TIME, type FlightStatusReport } from '@planar/shared';
import { useTranslation } from 'react-i18next';
import { Linking, Platform } from 'react-native';
import { clockAt, formatFlightDate } from '@/components/format';
import { SheetRow, SheetSection } from '@/components/kit/flight-sheet';
import { Stepper } from '@/components/kit/stepper';
import type { FlightRow } from '@/db/flights';
import { syncRemindersSoon } from '@/notifications/reminders';
import { useSettings } from '@/settings/store';
import { useTheme } from '@/theme/use-theme';
import { daysFromToday } from './date';

/** Shown from this many days before the flight. */
const DAYS_BEFORE = 7;
/** What the way to an airport starts at. */
const FIRST_TRAVEL_MIN = 45;

/**
 * When to leave for the airport. The way is set once per airport by the user, who can look it up in the
 * maps of the phone: Planar does not send where they are to anyone.
 */
export function LeaveSection({ flight, report, now }: { flight: FlightRow; report: FlightStatusReport | null | undefined; now: Date }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const travel = useSettings((s) => s.travelTimes[flight.dep_ident]);
  const saveTravelTime = useSettings((s) => s.setTravelTime);
  const margin = useSettings((s) => s.airportMargin);
  const saveMargin = useSettings((s) => s.setAirportMargin);
  const setTravel = (minutes: number | null) => {
    saveTravelTime(flight.dep_ident, minutes);
    syncRemindersSoon();
  };
  const setMargin = (minutes: number) => {
    saveMargin(minutes);
    syncRemindersSoon();
  };

  const plan = leavePlan(flight, report, travel ?? 0, margin);
  const days = daysFromToday(flight.departure_date, now);
  if (!plan || days > DAYS_BEFORE || plan.arriveAt + margin * 60_000 <= now.getTime()) return null;

  if (travel === undefined) {
    return (
      <SheetSection title={t('leave.section', { airport: flight.dep_code })} footer={t('leave.intro')}>
        <SheetRow
          icon={{ ios: 'car', fallback: '◎' }}
          tone="accent"
          label={t('leave.set')}
          onPress={() => setTravel(FIRST_TRAVEL_MIN)}
        />
      </SheetSection>
    );
  }

  const place = { lat: flight.dep_lat, lon: flight.dep_lon };
  const leaveDay = localDateString(new Date(plan.leaveAt));
  const travelText = formatDuration(travel);
  const marginText = formatDuration(margin);
  const openMaps = () =>
    void Linking.openURL(
      Platform.OS === 'ios'
        ? `https://maps.apple.com/?daddr=${flight.dep_lat},${flight.dep_lon}`
        : `https://www.google.com/maps/dir/?api=1&destination=${flight.dep_lat},${flight.dep_lon}`,
    ).catch(() => undefined);
  return (
    <SheetSection title={t('leave.section', { airport: flight.dep_code })} footer={plan.delayMin >= 15 ? t('leave.delayed', { delay: formatDuration(plan.delayMin) }) : t('leave.reminder')}>
      <SheetRow
        key="leave"
        icon={{ ios: 'figure.walk.departure', fallback: '→', color: colors.accent }}
        label={t(plan.leaveAt <= now.getTime() ? 'leave.now' : 'leave.at', { time: clockAt(plan.leaveAt, place, i18n.language) })}
        subtitle={[
          leaveDay === localDateString(now) ? null : formatFlightDate(leaveDay, i18n.language),
          t('leave.arrive', { airport: flight.dep_code, time: clockAt(plan.arriveAt, place, i18n.language) }),
        ].filter(Boolean).join(' · ')}
      />
      <SheetRow
        key="travel"
        icon={{ ios: 'car', fallback: '◎' }}
        label={t('leave.travel')}
        subtitle={travelText}
        accessory={
          <Stepper
            label={t('leave.travel')}
            value={travelText}
            // One step under the shortest way forgets it.
            onStep={(direction) => setTravel(travel + direction * TRAVEL_TIME.step < TRAVEL_TIME.min ? null : travel + direction * TRAVEL_TIME.step)}
            canIncrease={travel < TRAVEL_TIME.max}
          />
        }
      />
      <SheetRow
        key="margin"
        icon={{ ios: 'hourglass', fallback: '◴' }}
        label={t('leave.margin')}
        subtitle={marginText}
        accessory={
          <Stepper
            label={t('leave.margin')}
            value={marginText}
            onStep={(direction) => setMargin(margin + direction * AIRPORT_MARGIN.step)}
            canDecrease={margin > AIRPORT_MARGIN.min}
            canIncrease={margin < AIRPORT_MARGIN.max}
          />
        }
      />
      <SheetRow key="maps" icon={{ ios: 'map', fallback: '▦' }} tone="accent" label={t(Platform.OS === 'ios' ? 'leave.appleMaps' : 'leave.maps')} onPress={openMaps} />
    </SheetSection>
  );
}
