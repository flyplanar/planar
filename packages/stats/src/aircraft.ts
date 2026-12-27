/**
 * Aircraft types a passenger can collect. Providers and diaries name the same aircraft in many ways
 * ("Airbus A320 NEO", "A20N", "Boeing 777-300 ER"): each is brought back to one entry.
 */
export type AircraftMaker = 'airbus' | 'boeing' | 'embraer' | 'regional' | 'other';

/** What the outline of the aircraft is drawn from. Lengths in metres, rounded. */
export interface AircraftShape {
  length: number;
  span: number;
  engines: 2 | 3 | 4;
  /** Where the engines are: under the wings, on the tail, or propellers on a straight wing. */
  layout: 'wing' | 'tail' | 'prop' | 'delta';
}

export interface AircraftModel extends AircraftShape {
  /** ICAO type designator, stable: it names the sticker. */
  id: string;
  label: string;
  maker: AircraftMaker;
  /** Two aisles: the seat letters read differently. */
  wide: boolean;
}

type Entry = [id: string, label: string, length: number, span: number, options?: Partial<Pick<AircraftModel, 'engines' | 'layout' | 'wide'>>];
const WIDE = { wide: true } as const;
const WIDE4 = { wide: true, engines: 4 } as const;
const TAIL = { layout: 'tail' } as const;
const PROP = { layout: 'prop' } as const;

const CATALOG: Record<AircraftMaker, Entry[]> = {
  airbus: [
    ['BCS1', 'A220-100', 35, 35],
    ['BCS3', 'A220-300', 39, 35],
    ['A306', 'A300', 54, 45, WIDE],
    ['A310', 'A310', 47, 44, WIDE],
    ['A318', 'A318', 31, 34],
    ['A319', 'A319ceo', 34, 34],
    ['A19N', 'A319neo', 34, 36],
    ['A320', 'A320ceo', 38, 34],
    ['A20N', 'A320neo', 38, 36],
    ['A321', 'A321ceo', 45, 34],
    ['A21N', 'A321neo', 45, 36],
    ['A332', 'A330-200', 59, 60, WIDE],
    ['A333', 'A330-300', 64, 60, WIDE],
    ['A338', 'A330-800', 59, 64, WIDE],
    ['A339', 'A330-900', 64, 64, WIDE],
    ['A343', 'A340-300', 64, 60, WIDE4],
    ['A346', 'A340-600', 75, 63, WIDE4],
    ['A359', 'A350-900', 67, 65, WIDE],
    ['A35K', 'A350-1000', 74, 65, WIDE],
    ['A388', 'A380', 73, 80, WIDE4],
  ],
  boeing: [
    ['B712', '717', 38, 28, TAIL],
    ['B733', '737 Classic', 33, 29],
    ['B737', '737-700', 34, 36],
    ['B738', '737-800', 40, 36],
    ['B739', '737-900', 42, 36],
    ['B38M', '737 MAX 8', 40, 36],
    ['B39M', '737 MAX 9', 42, 36],
    ['B744', '747-400', 71, 64, WIDE4],
    ['B748', '747-8', 76, 68, WIDE4],
    ['B752', '757-200', 47, 38],
    ['B753', '757-300', 54, 38],
    ['B762', '767-200', 49, 48, WIDE],
    ['B763', '767-300', 55, 48, WIDE],
    ['B764', '767-400', 61, 52, WIDE],
    ['B772', '777-200', 64, 61, WIDE],
    ['B77L', '777-200LR', 64, 65, WIDE],
    ['B773', '777-300', 74, 61, WIDE],
    ['B77W', '777-300ER', 74, 65, WIDE],
    ['B788', '787-8', 57, 60, WIDE],
    ['B789', '787-9', 63, 60, WIDE],
    ['B78X', '787-10', 68, 60, WIDE],
  ],
  embraer: [
    ['E145', 'ERJ 145', 30, 20, TAIL],
    ['E170', 'E170', 30, 26],
    ['E75L', 'E175', 32, 29],
    ['E190', 'E190', 36, 29],
    ['E195', 'E195', 39, 29],
    ['E290', 'E190-E2', 36, 34],
    ['E295', 'E195-E2', 41, 35],
  ],
  regional: [
    ['AT43', 'ATR 42', 23, 25, PROP],
    ['AT72', 'ATR 72', 27, 27, PROP],
    ['DH8D', 'Dash 8 Q400', 33, 28, PROP],
    ['CRJ2', 'CRJ200', 27, 21, TAIL],
    ['CRJ7', 'CRJ700', 32, 23, TAIL],
    ['CRJ9', 'CRJ900', 36, 25, TAIL],
    ['CRJX', 'CRJ1000', 39, 26, TAIL],
  ],
  other: [
    ['C919', 'C919', 39, 36],
    ['AJ27', 'C909', 33, 27, TAIL],
    ['F70', 'Fokker 70', 31, 28, TAIL],
    ['F100', 'Fokker 100', 36, 28, TAIL],
    ['MD80', 'MD-80', 45, 33, TAIL],
    ['RJ85', 'Avro RJ / BAe 146', 29, 26, { engines: 4 }],
    ['SU95', 'Superjet 100', 30, 28],
    ['CONC', 'Concorde', 62, 26, { engines: 4, layout: 'delta' }],
  ],
};

export const AIRCRAFT_MODELS: readonly AircraftModel[] = (Object.keys(CATALOG) as AircraftMaker[]).flatMap((maker) =>
  CATALOG[maker].map(([id, label, length, span, options]) => ({ id, label, maker, length, span, engines: 2, layout: 'wing', wide: false, ...options }) as AircraftModel),
);

const byId = new Map(AIRCRAFT_MODELS.map((model) => [model.id, model]));

/** Other designators of an entry of the catalogue. */
const ALIASES: Record<string, string> = {
  A30B: 'A306', A342: 'A343', A345: 'A346', B734: 'B733', B735: 'B733', B741: 'B744', E75S: 'E75L', E135: 'E145', E35L: 'E145',
  AT45: 'AT43', AT46: 'AT43', AT75: 'AT72', AT76: 'AT72', CRJ1: 'CRJ2', MD81: 'MD80', MD82: 'MD80', MD83: 'MD80', MD87: 'MD80', MD88: 'MD80',
  RJ1H: 'RJ85', RJ70: 'RJ85', B461: 'RJ85', B462: 'RJ85', B463: 'RJ85',
};

/** Read in order, on the name in capitals without spaces, dashes or slashes. The precise ones come first. */
const NAMES: [RegExp, string][] = [
  [/A220100|CS100/, 'BCS1'], [/A220300|CS300/, 'BCS3'],
  [/A300/, 'A306'], [/A310/, 'A310'], [/A318/, 'A318'],
  [/A319(1\d\d)?(NEO|N(?![A-Z]))/, 'A19N'], [/A319/, 'A319'],
  [/A320(2\d\d)?(NEO|N(?![A-Z]))/, 'A20N'], [/A320/, 'A320'],
  [/A321(2\d\d)?(NEO|NX?(?![A-Z])|N?X?LR)/, 'A21N'], [/A321/, 'A321'],
  [/A330800/, 'A338'], [/A330900/, 'A339'], [/A3302/, 'A332'], [/A3303/, 'A333'], [/A330NEO/, 'A339'],
  [/A340[23]/, 'A343'], [/A340[56]/, 'A346'],
  [/A35010/, 'A35K'], [/A3509/, 'A359'], [/A380/, 'A388'],
  [/717/, 'B712'],
  [/737MAX8|7378MAX|7378200/, 'B38M'], [/737MAX9|7379MAX/, 'B39M'],
  [/737[345]\d\d/, 'B733'], [/7377/, 'B737'], [/7378/, 'B738'], [/7379/, 'B739'],
  [/7474/, 'B744'], [/7478/, 'B748'],
  [/7572/, 'B752'], [/7573/, 'B753'],
  [/7672/, 'B762'], [/7673/, 'B763'], [/7674/, 'B764'],
  [/777200LR|777L/, 'B77L'], [/7772/, 'B772'], [/777300ER|777W/, 'B77W'], [/7773/, 'B773'],
  [/78710/, 'B78X'], [/7878/, 'B788'], [/7879/, 'B789'],
  [/(ERJ?|EMB|EMBRAER|E)1[34][05]/, 'E145'],
  [/E?190E2|E290/, 'E290'], [/E?195E2|E295/, 'E295'],
  [/(^|E|J|R|EMB)170/, 'E170'], [/(^|E|J|R|EMB)175/, 'E75L'], [/(^|E|J|R|EMB)190/, 'E190'], [/(^|E|J|R|EMB)195/, 'E195'],
  [/ATR42/, 'AT43'], [/ATR72/, 'AT72'], [/Q400|DASH8.*400|DHC8.*400/, 'DH8D'],
  [/CRJ?1000|CRJX/, 'CRJX'], [/CRJ?[12]00/, 'CRJ2'], [/CRJ?700/, 'CRJ7'], [/CRJ?900/, 'CRJ9'],
  [/C919/, 'C919'], [/ARJ21|C909/, 'AJ27'],
  [/(FOKKER|^F)70/, 'F70'], [/(FOKKER|^F)100/, 'F100'], [/MD8\d/, 'MD80'], [/RJ(70|85|100)|BAE146/, 'RJ85'],
  [/SUPERJET|SSJ/, 'SU95'], [/CONCORDE/, 'CONC'],
];

/** The aircraft of the catalogue behind a provider's name or designator; null when the variant is not told. */
export function aircraftModel(name: string | null | undefined): AircraftModel | null {
  const text = name?.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!text) return null;
  const id = byId.has(text) ? text : (ALIASES[text] ?? NAMES.find(([pattern]) => pattern.test(text))?.[1]);
  return id ? (byId.get(id) ?? null) : null;
}

export type SeatPosition = 'window' | 'middle' | 'aisle';

/** Position of a seat from its letter, on the usual cabin layouts; null when the letter does not tell. */
export function seatPosition(seat: string | null | undefined, wide: boolean): SeatPosition | null {
  const letter = /^\d{1,3}([A-L])$/.exec(seat?.trim().toUpperCase().replace(/[\s-]/g, '') ?? '')?.[1];
  if (!letter) return null;
  if (wide || letter > 'F') {
    // On two aisles F is by the aisle in rows of nine and in the middle in rows of ten.
    if (letter === 'F' || letter === 'I') return null;
    return 'AKL'.includes(letter) ? 'window' : 'CDGH'.includes(letter) ? 'aisle' : 'middle';
  }
  return 'AF'.includes(letter) ? 'window' : 'CD'.includes(letter) ? 'aisle' : 'middle';
}

export interface CollectedAircraft {
  model: AircraftModel;
  flights: number;
  /** Start of the first flight on this type (ms since epoch). */
  firstAt: number;
}

/** The types flown, by model id. Flights whose type is unknown or incomplete are left out. */
export function collectAircraft(flights: readonly { startedAt: number; aircraftType?: string | null }[]): Map<string, CollectedAircraft> {
  const collected = new Map<string, CollectedAircraft>();
  for (const { startedAt, aircraftType } of flights) {
    const model = aircraftModel(aircraftType);
    if (!model) continue;
    const known = collected.get(model.id);
    collected.set(model.id, { model, flights: (known?.flights ?? 0) + 1, firstAt: Math.min(known?.firstAt ?? startedAt, startedAt) });
  }
  return collected;
}
