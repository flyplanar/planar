import { create } from 'zustand';

export interface PrepareState {
  phase: 'idle' | 'running' | 'error';
  step: 'world' | 'corridor' | 'terrain' | 'pois' | null;
  /** Airport plans are being fetched, after (or without) the rest. */
  airports: boolean;
  done: number;
  total: number;
  error: string | null;
}

const IDLE: PrepareState = { phase: 'idle', step: null, done: 0, total: 0, error: null, airports: false };

/** Download progress per flight, so it survives leaving and reopening the flight screen. */
export const usePrepare = create<{ byFlight: Record<string, PrepareState> }>()(() => ({ byFlight: {} }));

export const prepareStateOf = (flightId: string) => usePrepare.getState().byFlight[flightId] ?? IDLE;

export function setPrepare(flightId: string, patch: Partial<PrepareState>): void {
  usePrepare.setState((s) => ({
    byFlight: { ...s.byFlight, [flightId]: { ...(s.byFlight[flightId] ?? IDLE), ...patch } },
  }));
}

export const usePrepareState = (flightId: string) => usePrepare((s) => s.byFlight[flightId] ?? IDLE);
