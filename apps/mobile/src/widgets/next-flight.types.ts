/** Ready-to-render values shared by the iOS timeline and Android snapshot widgets. */
export type NextFlightProps = {
  /** Empty when there is no upcoming flight. */
  id: string;
  number: string;
  from: string;
  to: string;
  fromCity: string;
  toCity: string;
  /** "Today", "Tomorrow", "In 3 days", or the date. */
  when: string;
  /** Scheduled/expected local departure time from the status provider, or ''. */
  time: string;
  /** Departure instant (ms) when known, for a live countdown; 0 otherwise. */
  departsAt: number;
  gate: string;
  status: string;
  /** Provider attribution ("AeroDataBox") when time, gate or status come from it; '' otherwise. */
  source: string;
  emptyTitle: string;
  emptyHint: string;
};

export const EMPTY_NEXT_FLIGHT: NextFlightProps = {
  id: '',
  number: '',
  from: '',
  to: '',
  fromCity: '',
  toCity: '',
  when: '',
  time: '',
  departsAt: 0,
  gate: '',
  status: '',
  source: '',
  emptyTitle: 'No upcoming flight',
  emptyHint: 'Add one in Planar',
};
