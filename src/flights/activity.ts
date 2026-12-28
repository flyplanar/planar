import { create } from 'zustand';

/** Tells the screens that something stored about the user's flights changed (status, real times, cancellation). */
export const useFlightsActivity = create<{
  version: number;
  /** Past flights still to look up while that runs, null otherwise. */
  completing: number | null;
}>()(() => ({ version: 0, completing: null }));

export const flightsChanged = (): void => useFlightsActivity.setState((s) => ({ version: s.version + 1 }));
