/** Ready-to-render values shared by the iOS timeline and Android snapshot widgets. */
export type NextFlightProps = {
  /** Empty when there is no upcoming flight. */
  id: string;
  number: string;
  /** "easyJet", or '' when unknown. */
  airline: string;
  /** file:// URL of the airline logo in the directory shared with the widget, or ''. */
  logo: string;
  /** Airline code shown on a coloured tile when there is no logo, or ''. */
  airlineCode: string;
  /** Tile colour, dark enough for white text. */
  airlineColor: string;
  from: string;
  to: string;
  fromCity: string;
  toCity: string;
  /** "Today", "Tomorrow", "In 3 days"; the date when nothing would keep that up to date. */
  when: string;
  /** Short departure date ("Mon 28 Dec"), or '' when `when` already shows it. */
  date: string;
  /** Local departure time, from the status provider or else from the saved flight, or ''. */
  time: string;
  /** Departure instant (ms) when known, for a live countdown; 0 otherwise. */
  departsAt: number;
  /** Departure is close enough for the countdown to replace `when`. */
  soon: boolean;
  gate: string;
  /** The gate alone ("C9") and the seat ("12A"), for the small Lock Screen widgets. */
  gateCode: string;
  seat: string;
  status: string;
  emptyTitle: string;
  emptyHint: string;
};

export const EMPTY_NEXT_FLIGHT: NextFlightProps = {
  id: '',
  number: '',
  airline: '',
  logo: '',
  airlineCode: '',
  airlineColor: '',
  from: '',
  to: '',
  fromCity: '',
  toCity: '',
  when: '',
  date: '',
  time: '',
  departsAt: 0,
  soon: false,
  gate: '',
  gateCode: '',
  seat: '',
  status: '',
  emptyTitle: 'No upcoming flight',
  emptyHint: 'Add one in Planar',
};
