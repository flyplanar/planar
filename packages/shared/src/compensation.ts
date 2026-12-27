/**
 * Compensation a disrupted flight may give right to: Regulation (EC) 261/2004 and its British copy.
 * Regulation (EU) 2026/2202 keeps the amounts and applies from 23 October 2027; from then on, a delay of
 * exactly three hours no longer counts. The reason of the disruption is unknown here, so this is only
 * ever a "maybe": extraordinary circumstances (weather, strikes of the control…) exempt the airline.
 */

/** Countries where the regulation applies: the Union with its outermost regions, Iceland, Norway and Switzerland. */
const EU = new Set(
  ('AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE ' + 'GP MQ GF RE YT MF ' + 'IS NO CH').split(' '),
);

/** ICAO codes of the airlines licensed there, which are covered on their way in as well. */
const EU_AIRLINES = new Set(
  ('AFR HOP TVF CRL FBU CCM FWI REU DLH CLH EWG EWE CFG TUI OCN AUA LDM SWR EDW EZS BEL TUB JAF KLM KLC TRA TFL MPH ' +
    'IBE IBS ANE VLG AEA IBK VOE SAS NOZ NAX NSZ WIF FIN ICE FPY ITY DLA NOS RYR LDA MAY EIN EIR STK EJU ' +
    'TAP PGA RZO SAT AEE OAL SEH LOT ENT WZZ WMT CSA TVS LGL BTI LZB ROT TJB CTN AMC KMM NVR CYP ' +
    'BLX NAN RYS IBB LVL MBU CXI CND TVP TVL TVQ').split(' '),
);
const UK_AIRLINES = new Set('BAW SHT CFE EFW EZY VIR EXS TOM LOG EZE WUK RUK EUK UBT AWC'.split(' '));

export interface DisruptedFlight {
  departure_date: string;
  /** ISO country codes of both airports. */
  from: string | null;
  to: string | null;
  /** ICAO code of the operating airline, when known. */
  airline: string | null;
  distanceM: number;
  /** Minutes late on arrival; null when unknown. */
  arrivalDelay: number | null;
  cancelled: boolean;
}

export interface Compensation {
  law: 'eu' | 'uk';
  /** Per passenger. For a cancellation, the most it can be. */
  amount: number;
  currency: 'EUR' | 'GBP';
}

/** From this date on, the delay must exceed three hours instead of reaching them. */
const REFORM_DATE = '2027-10-23';

function lawOf({ from, to, airline }: DisruptedFlight): Compensation['law'] | null {
  if (!from || !to) return null;
  if (EU.has(from)) return 'eu';
  if (from === 'GB') return 'uk';
  if (!airline) return null;
  if (EU.has(to)) return EU_AIRLINES.has(airline) ? 'eu' : null;
  if (to === 'GB') return UK_AIRLINES.has(airline) || EU_AIRLINES.has(airline) ? 'uk' : null;
  return null;
}

/** What each passenger may claim, or null when nothing is due whatever the reason. */
export function possibleCompensation(flight: DisruptedFlight): Compensation | null {
  const law = lawOf(flight);
  if (!law) return null;
  const { arrivalDelay, cancelled, distanceM } = flight;
  if (!cancelled) {
    if (arrivalDelay === null || arrivalDelay < 180) return null;
    if (law === 'eu' && flight.departure_date >= REFORM_DATE && arrivalDelay === 180) return null;
  }
  const km = distanceM / 1000;
  const [short, medium, long] = law === 'eu' ? [250, 400, 600] : [220, 350, 520];
  const currency = law === 'eu' ? 'EUR' : 'GBP';
  if (km <= 1500) return { law, amount: short!, currency };
  const inside = law === 'eu' && EU.has(flight.from!) && EU.has(flight.to!);
  if (km <= 3500 || inside) return { law, amount: medium!, currency };
  const halved = !cancelled && arrivalDelay! < 240;
  return { law, amount: halved ? long! / 2 : long!, currency };
}
