import { BudgetError, isFlightOver, isReportOutdated, ProviderError, STATUS_PROVIDER_INFO, type FlightStatusReport, type StatusProviderId } from '@planar/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FlightRow } from '@/db/flights';
import { getFlightStatus } from '@/db/flight-status';
import { useFlightsActivity } from '@/flights/activity';
import { completeFlight } from '@/flights/history';
import { useFriendsActivity } from '@/friends/activity';
import { isRefreshDue, NoKeyError, refreshFlightStatus, statusSources } from '@/providers/flight-status';
import { useSettings } from '@/settings/store';

export function daysFromToday(date: string): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const today = new Date();
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 86_400_000);
}

export interface FlightStatusState {
  /** undefined while the stored report is being read, null when there is none. */
  report: FlightStatusReport | null | undefined;
  /** null until the keychain has been read. */
  hasKey: boolean | null;
  hasNumber: boolean;
  busy: boolean;
  note: string | null;
  refresh: () => Promise<void>;
}

/** Where the status of a flight is kept, and how it is asked for on demand. Must keep the same identity between renders. */
export interface StatusSource<F extends FlightRow> {
  read: (flight: F) => Promise<FlightStatusReport | null>;
  refresh: (flight: F) => Promise<{ report?: FlightStatusReport | null; problem?: 'notFound' | 'unknown' }>;
}

/** The user's own flights: a flight that is over is completed with its real times. */
const OWN: StatusSource<FlightRow> = {
  read: (flight) => getFlightStatus(flight.id),
  refresh: async (flight) => {
    const stored = await getFlightStatus(flight.id);
    const now = new Date();
    if (isFlightOver(flight, stored, now) && !isReportOutdated(flight, stored, now)) {
      const outcome = await completeFlight(flight);
      if (outcome === 'live') return { report: await getFlightStatus(flight.id) };
      return outcome === 'unknown' ? { problem: 'unknown' } : {};
    }
    const report = await refreshFlightStatus(flight);
    if (!report) return { problem: 'notFound' };
    // Its status is stored by now: real times that cannot be saved yet are asked for later.
    if (isFlightOver(flight, report, new Date())) await completeFlight(flight).catch(() => undefined);
    return { report };
  },
};

export const useFlightStatus = (flight: FlightRow): FlightStatusState => useStatusFrom(OWN, flight);

/** Status of a flight: the stored report, who can be asked and an on-demand refresh. */
export function useStatusFrom<F extends FlightRow>(source: StatusSource<F>, flight: F): FlightStatusState {
  const { t } = useTranslation();
  const [report, setReport] = useState<FlightStatusReport | null | undefined>(undefined);
  const [provider, setProvider] = useState<StatusProviderId | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const hasNumber = !!flight.carrier && !!flight.number;
  const chosen = useSettings((s) => s.statusProvider);
  const own = useFlightsActivity((s) => s.version);
  const friends = useFriendsActivity((s) => s.version);
  const version = own + friends;
  const name = STATUS_PROVIDER_INFO[provider ?? chosen].name;

  const refresh = useCallback(async () => {
    setBusy(true);
    setNote(null);
    try {
      const { report: found, problem } = await source.refresh(flight);
      if (found) setReport(found);
      if (problem) setNote(problem === 'unknown' ? t('flown.unknown') : t('status.notFound', { name }));
    } catch (e) {
      if (e instanceof NoKeyError) setProvider(null);
      else if (e instanceof BudgetError) setNote(t('status.budget', { name }));
      else if (e instanceof ProviderError && e.kind === 'auth') setNote(t('status.badKey', { name }));
      else if (e instanceof ProviderError && e.kind === 'quota') setNote(t('status.quota', { name }));
      else setNote(t('status.error'));
    } finally {
      setBusy(false);
    }
  }, [source, flight, name, t]);

  // Read again on focus, as a key may have changed in Settings, and when a refresh elsewhere stored something.
  // The version must really be used, or the React compiler drops it.
  useFocusEffect(
    useCallback(() => {
      let active = version >= 0;
      void (async () => {
        const [stored, sources] = await Promise.all([source.read(flight), statusSources(flight).catch(() => [])]);
        if (!active) return;
        setReport(stored);
        setProvider(sources[0] ?? null);
        if (!sources.length) setNote(null);
        else if (await isRefreshDue(flight, stored).catch(() => false)) if (active) void refresh();
      })();
      return () => {
        active = false;
      };
    }, [source, flight, version, refresh]),
  );

  return { report, hasKey: provider === undefined ? null : provider !== null, hasNumber, busy, note, refresh };
}
