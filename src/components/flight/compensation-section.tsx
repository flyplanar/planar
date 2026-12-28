import { allowsOtherLiveSources, distanceM, formatDuration, possibleCompensation, type Compensation, type FlightStatusReport } from '@planar/shared';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking } from 'react-native';
import { SheetRow, SheetSection } from '@/components/kit/flight-sheet';
import { airlineByCode } from '@/db/airlines';
import { getAirportByCode } from '@/db/airports';
import type { FlightRow } from '@/db/flights';

/** The airline owes nothing for a cancellation announced this long before. */
const NOTICE_MS = 14 * 86_400_000;

async function compensationFor(flight: FlightRow, arrivalDelay: number | null): Promise<Compensation | null> {
  const [from, to, airline] = await Promise.all([
    getAirportByCode(flight.dep_ident),
    getAirportByCode(flight.arr_ident),
    flight.carrier ? airlineByCode(flight.carrier) : null,
  ]);
  return possibleCompensation({
    departure_date: flight.departure_date,
    from: from?.country ?? null,
    to: to?.country ?? null,
    airline: airline?.icao ?? null,
    distanceM: distanceM({ lat: flight.dep_lat, lon: flight.dep_lon }, { lat: flight.arr_lat, lon: flight.arr_lon }),
    arrivalDelay,
    cancelled: flight.cancelled_at !== null,
  });
}

/** What the passenger may claim for a long delay or a cancellation, with the official page that explains it. */
export function CompensationSection({ flight, report }: { flight: FlightRow; report: FlightStatusReport | null | undefined }) {
  const { t, i18n } = useTranslation();
  const [found, setFound] = useState<{ flight: FlightRow; compensation: Compensation | null } | null>(null);
  const cancelled = flight.cancelled_at !== null;
  // Only the arrival counts, never the departure.
  const delay = flight.arr_actual_at !== null && flight.arr_scheduled_at !== null ? Math.floor((flight.arr_actual_at - flight.arr_scheduled_at) / 60_000) : null;
  const announcedEarly = cancelled && Date.parse(`${flight.departure_date}T12:00:00Z`) - flight.cancelled_at! >= NOTICE_MS;
  // FlightAware does not let its data support a claim.
  const allowed = flight.record_source !== 'flightaware' && allowsOtherLiveSources(report);
  const eligible = allowed && !announcedEarly && (cancelled || (delay !== null && delay >= 180 && delay <= 2 * 24 * 60));
  useEffect(() => {
    if (!eligible) return;
    let active = true;
    compensationFor(flight, delay)
      .then((compensation) => active && setFound({ flight, compensation }))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [eligible, flight, delay]);

  const compensation = eligible && found?.flight === flight ? found.compensation : null;
  if (!compensation) return null;
  const { law, currency, amount } = compensation;
  const money = new Intl.NumberFormat(i18n.language, { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount);
  const language = i18n.language.startsWith('fr') ? 'fr' : 'en';
  const url = law === 'eu'
    ? `https://europa.eu/youreurope/citizens/travel/passenger-rights/air/index_${language}.htm`
    : 'https://www.caa.co.uk/air-passengers/travel-problems-and-rights/';
  return (
    <SheetSection title={t('compensation.section')} footer={t(cancelled ? 'compensation.cancelled' : 'compensation.delayed')}>
      <SheetRow
        key="amount"
        icon={{ ios: currency === 'EUR' ? 'eurosign.circle' : 'sterlingsign.circle', fallback: currency === 'EUR' ? '€' : '£' }}
        label={t(cancelled ? 'compensation.upTo' : 'compensation.each', { amount: money })}
        subtitle={cancelled ? null : t('compensation.late', { delay: formatDuration(delay!) })}
      />
      <SheetRow key="rights" icon={{ ios: 'info.circle', fallback: 'i' }} tone="accent" label={t(law === 'eu' ? 'compensation.rightsEu' : 'compensation.rightsUk')} accessibilityRole="link" onPress={() => void Linking.openURL(url).catch(() => undefined)} />
    </SheetSection>
  );
}
