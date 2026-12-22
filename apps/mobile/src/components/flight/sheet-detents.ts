/** Resting heights of the flight sheet on the Flights map, as shares of the screen height. */
export const FLIGHT_SHEET_DETENTS = [0.3, 0.58, 1] as const;
/** The sheet opens half-way: the route above it, the essentials of the flight inside it. */
export const FLIGHT_SHEET_INITIAL = 1;
export const FLIGHT_SHEET_REST = FLIGHT_SHEET_DETENTS[FLIGHT_SHEET_INITIAL];
