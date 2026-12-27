import { BudgetError, isFlightOver, isReportOutdated, ProviderError, STATUS_PROVIDER_INFO, type FlightStatusReport, type StatusProviderId } from '@planar/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FlightRow } from '@/db/flights';
import { getFlightStatus } from '@/db/flight-status';
import { useFlightsActivity } from '@/flights/activity';
import { completeFlight } from '@/flights/history';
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

/** Status of a flight: the stored report, who can be asked and an on-demand refresh, which completes a flight that is over. */
export function useFlightStatus(flight: FlightRow): FlightStatusState {
  const { t } = useTranslation();
  const [report, setReport] = useState<FlightStatusReport | null | undefined>(undefined);
  const [source, setSource] = useState<StatusProviderId | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const hasNumber = !!flight.carrier && !!flight.number;
  const chosen = useSettings((s) => s.statusProvider);
  const version = useFlightsActivity((s) => s.version);
  const name = STATUS_PROVIDER_INFO[source ?? chosen].name;

  const refresh = useCallback(async () => {
    setBusy(true);
    setNote(null);
    try {
      const stored = await getFlightStatus(flight.id);
      const now = new Date();
      if (isFlightOver(flight, stored, now) && !isReportOutdated(flight, stored, now)) {
        const outcome = await completeFlight(flight);
        if (outcome === 'live') setReport(await getFlightStatus(flight.id));
        else if (outcome === 'unknown') setNote(t('flown.unknown'));
        return;
      }
      const r = await refreshFlightStatus(flight);
      if (!r) {
        setNote(t('status.notFound', { name }));
        return;
      }
      setReport(r);
      if (isFlightOver(flight, r, new Date())) await completeFlight(flight);
    } catch (e) {
      if (e instanceof NoKeyError) setSource(null);
      else if (e instanceof BudgetError) setNote(t('status.budget', { name }));
      else if (e instanceof ProviderError && e.kind === 'auth') setNote(t('status.badKey', { name }));
      else if (e instanceof ProviderError && e.kind === 'quota') setNote(t('status.quota', { name }));
      else setNote(t('status.error'));
    } finally {
      setBusy(false);
    }
  }, [flight, name, t]);

  // Read again on focus, as a key may have changed in Settings, and when a refresh elsewhere stored something.
  // The version must really be used, or the React compiler drops it.
  useFocusEffect(
    useCallback(() => {
      let active = version >= 0;
      void (async () => {
        const [stored, sources] = await Promise.all([getFlightStatus(flight.id), statusSources(flight).catch(() => [])]);
        if (!active) return;
        setReport(stored);
        setSource(sources[0] ?? null);
        if (!sources.length) setNote(null);
        else if (await isRefreshDue(flight, stored).catch(() => false)) if (active) void refresh();
      })();
      return () => {
        active = false;
      };
    }, [flight, version, refresh]),
  );

  return { report, hasKey: source === undefined ? null : source !== null, hasNumber, busy, note, refresh };
}
