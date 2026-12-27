/** The logbook's statistics, and where the user wants each one. Their values are in stat-values.ts. */
export type StatId =
  | 'flights' | 'distance' | 'airborne' | 'longest' | 'shortest' | 'night' | 'lostTime' | 'onTime' | 'busiestDay' | 'busiestMonth'
  | 'airports' | 'countries' | 'topRoute' | 'favoriteAirport'
  | 'topAircraft' | 'topRegistration' | 'aircraftTypes' | 'topAirline' | 'airlines' | 'seat'
  | 'earth' | 'moon' | 'altitude' | 'dilation';

/** Pinned to the logbook, on the "Other stats" page, or switched off. */
export type StatPlace = 'pinned' | 'more' | 'off';
export type StatPlaces = Partial<Record<StatId, StatPlace>>;

export const STAT_GROUPS = [
  { id: 'flights', stats: ['flights', 'distance', 'airborne', 'longest', 'shortest', 'night', 'lostTime', 'onTime', 'busiestDay', 'busiestMonth'] },
  { id: 'places', stats: ['airports', 'countries', 'topRoute', 'favoriteAirport'] },
  { id: 'aircraft', stats: ['topAircraft', 'topRegistration', 'aircraftTypes', 'topAirline', 'airlines', 'seat'] },
  { id: 'perspective', stats: ['earth', 'moon', 'altitude', 'dilation'] },
] as const satisfies readonly { id: string; stats: readonly StatId[] }[];

export type StatGroupId = (typeof STAT_GROUPS)[number]['id'];

export const STAT_IDS: readonly StatId[] = STAT_GROUPS.flatMap((group): readonly StatId[] => group.stats);

export const MAX_PINNED = 5;

const PINNED_BY_DEFAULT: readonly StatId[] = ['flights', 'distance', 'airborne', 'airports', 'countries'];

/** A stat the user never moved keeps its default place, so new ones show up on the "Other stats" page. */
export const placeOf = (places: StatPlaces, id: StatId): StatPlace => places[id] ?? (PINNED_BY_DEFAULT.includes(id) ? 'pinned' : 'more');

export const statsAt = (places: StatPlaces, place: StatPlace): StatId[] => STAT_IDS.filter((id) => placeOf(places, id) === place);

/** Moves a stat; one more than the maximum cannot be pinned. */
export function moveStat(places: StatPlaces, id: StatId, place: StatPlace): StatPlaces {
  if (place === 'pinned' && placeOf(places, id) !== 'pinned' && statsAt(places, 'pinned').length >= MAX_PINNED) return places;
  return { ...places, [id]: place };
}
