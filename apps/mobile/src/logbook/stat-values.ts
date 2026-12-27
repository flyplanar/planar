/** Text of every statistic of the logbook for one selection of flights. */
import { convertAltitude, formatDuration, type AltitudeUnit } from '@planar/shared';
import { earthLaps, EARTH_EQUATOR_CIRCUMFERENCE, EARTH_MOON_MEAN_DISTANCE, moonProgress, type LoggedFlight, type SeatPosition, type YearRecap } from '@planar/stats';
import type { TFunction } from 'i18next';
import { formatKm } from '@/components/format';
import type { StatId } from './stats-list';

export interface StatValue {
  /** Null when the flights do not tell: no seat, no real time, no recorded track. */
  value: string | null;
  detail?: string;
}

const EVEREST_M = 8849;

const sentenceCase = (text: string, language: string) => text.charAt(0).toLocaleUpperCase(language) + text.slice(1);

export function statValues(recap: YearRecap, flights: readonly LoggedFlight[], recorded: boolean, altitudeUnit: AltitudeUnit, t: TFunction, language: string): Record<StatId, StatValue> {
  const nf = new Intl.NumberFormat(language, { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
  const percent = (ratio: number, digits: number) => new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: digits }).format(ratio);
  const km = (m: number) => formatKm(m, language);
  const flown = (count: number) => t('logbook.flights', { count });
  const day = (date: string, format: Intl.DateTimeFormatOptions) => {
    const [y, m, d] = date.split('-').map(Number);
    return sentenceCase(new Intl.DateTimeFormat(language, format).format(new Date(y!, m! - 1, d ?? 1)), language);
  };
  const leg = (flight: LoggedFlight | null): StatValue => ({
    value: flight && km(flight.distanceM),
    detail: flight?.from && flight.to ? `${flight.from} → ${flight.to}` : undefined,
  });
  const tally = (item: { name: string; count: number } | null): StatValue => ({ value: item?.name ?? null, detail: item ? flown(item.count) : undefined });
  const list = (names: readonly string[]): StatValue => ({ value: names.length ? nf.format(names.length) : null, detail: names.join(', ') });

  const { delays, seats, busiestDay, busiestMonth, topRegistration } = recap;
  const worst = delays?.worst;
  const seatNames = { window: t('stats.window'), aisle: t('stats.aisle'), middle: t('stats.middle') };
  const seatOrder = seats ? (Object.keys(seatNames) as SeatPosition[]).filter((p) => seats[p]).sort((a, b) => seats[b] - seats[a]) : [];
  const laps = earthLaps(recap.distanceM);
  const moon = moonProgress(recap.distanceM);
  const altitudes = flights.flatMap((f) => (f.maxAltitudeM === null ? [] : [f.maxAltitudeM]));
  const highest = altitudes.length ? Math.max(...altitudes) : null;
  const dilationS = flights.reduce((sum, f) => sum + f.timeDilationS, 0);

  return {
    flights: { value: nf.format(recap.flights) },
    distance: { value: km(recap.distanceM) },
    airborne: { value: formatDuration(recap.airborneS / 60) },
    longest: leg(recap.longest),
    shortest: leg(recap.shortest),
    night: { value: nf.format(recap.nightFlights), detail: t('stats.nightDetail') },
    lostTime: { value: delays && formatDuration(delays.lostMin), detail: delays ? t('logbook.lostTimeDetail', { count: delays.flights }) : undefined },
    onTime: {
      value: delays && percent(delays.onTime / delays.flights, 0),
      detail: worst?.from && worst.to ? t('logbook.worstDelay', { route: `${worst.from}–${worst.to}`, delay: formatDuration(worst.delayMin ?? 0) }) : t('logbook.onTimeDetail'),
    },
    busiestDay: { value: busiestDay && flown(busiestDay.count), detail: busiestDay ? day(busiestDay.name, { day: 'numeric', month: 'long', year: 'numeric' }) : undefined },
    busiestMonth: { value: busiestMonth && flown(busiestMonth.count), detail: busiestMonth ? day(busiestMonth.name, { month: 'long', year: 'numeric' }) : undefined },
    airports: { value: nf.format(recap.airports) },
    countries: { value: nf.format(recap.countriesVisited), detail: t('logbook.countriesFlownDetail', { count: recap.countriesFlown }) },
    topRoute: { value: recap.topRoute?.route ?? null, detail: recap.topRoute ? flown(recap.topRoute.count) : undefined },
    favoriteAirport: { value: recap.favoriteAirport?.code ?? null, detail: recap.favoriteAirport ? t('stats.visits', { count: recap.favoriteAirport.count }) : undefined },
    topAircraft: tally(recap.topAircraft),
    topRegistration: topRegistration
      ? { value: topRegistration.name, detail: [topRegistration.aircraft, flown(topRegistration.count)].filter(Boolean).join(' · ') }
      : { value: recap.registrations ? t('stats.neverTwice') : null, detail: t('stats.neverTwiceDetail', { count: recap.registrations }) },
    aircraftTypes: list(recap.aircraftTypes),
    topAirline: tally(recap.topAirline),
    airlines: list(recap.companies),
    seat: {
      value: seats && seatOrder[0] ? seatNames[seatOrder[0]] : null,
      detail: seats ? seatOrder.map((p) => `${seatNames[p]} ${nf.format(seats[p])}`).join(' · ') : undefined,
    },
    earth: {
      value: percent(laps.ratio, 1),
      detail: laps.laps >= 1 ? t('logbook.earthLapsDone', { count: laps.laps }) : t('logbook.earthLapsLeft', { distance: km((1 - laps.progress) * EARTH_EQUATOR_CIRCUMFERENCE.value) }),
    },
    moon: {
      value: percent(moon.ratio, 1),
      detail: moon.ratio >= 1 ? t('logbook.moonDone') : t('logbook.moonLeft', { distance: km(EARTH_MOON_MEAN_DISTANCE.value - recap.distanceM) }),
    },
    altitude: {
      value: highest === null ? null : `${nf.format(convertAltitude(highest, altitudeUnit))} ${t(`units.${altitudeUnit}`)}`,
      detail: highest === null ? undefined : t('logbook.altitudeEverest', { times: nf1.format(highest / EVEREST_M) }),
    },
    dilation: {
      value: recorded ? t('logbook.dilationValue', { sign: dilationS >= 0 ? '+' : '−', nanoseconds: nf.format(Math.abs(dilationS) * 1e9) }) : null,
      detail: dilationS >= 0 ? t('logbook.dilationOlder') : t('logbook.dilationYounger'),
    },
  };
}
