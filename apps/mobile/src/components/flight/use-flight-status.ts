import { ProviderError, STATUS_PROVIDER_INFO, type FlightStatusReport } from '@planar/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FlightRow } from '@/db/flights';
import { getFlightStatus } from '@/db/flight-status';
import { getStatusKey, mayAutoRefresh, NoKeyError, refreshFlightStatus } from '@/providers/flight-status';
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

/** Today's status of a flight: the stored report, the key state and an on-demand refresh. */
export function useFlightStatus(flight: FlightRow): FlightStatusState {
  const { t } = useTranslation();
  const [report, setReport] = useState<FlightStatusReport | null | undefined>(undefined);
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const hasNumber = !!flight.carrier && !!flight.number;
  const provider = useSettings((s) => s.statusProvider);
  const name = STATUS_PROVIDER_INFO[provider].name;

  const refresh = useCallback(async () => {
    setBusy(true);
    setNote(null);
    try {
      const r = await refreshFlightStatus(flight);
      if (r) setReport(r);
      else setNote(t('status.notFound', { name }));
    } catch (e) {
      if (e instanceof NoKeyError) setHasKey(false);
      else if (e instanceof ProviderError && e.kind === 'auth') setNote(t('status.badKey', { name }));
      else if (e instanceof ProviderError && e.kind === 'quota') setNote(t('status.quota', { name }));
      else setNote(t('status.error', { message: e instanceof Error ? e.message : String(e) }));
    } finally {
      setBusy(false);
    }
  }, [flight, name, t]);

  // Re-read on focus: the key may have been added, changed or removed in Settings meanwhile.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void (async () => {
        const [stored, key] = await Promise.all([getFlightStatus(flight.id), getStatusKey(provider).catch(() => null)]);
        if (!active) return;
        setReport(stored);
        setHasKey(!!key);
        if (!key) setNote(null);
        const near = Math.abs(daysFromToday(flight.departure_date)) <= 1;
        if (key && hasNumber && near && mayAutoRefresh(flight.id, stored?.fetchedAt ?? null)) void refresh();
      })();
      return () => {
        active = false;
      };
    }, [flight.id, flight.departure_date, hasNumber, provider, refresh]),
  );

  return { report, hasKey, hasNumber, busy, note, refresh };
}
