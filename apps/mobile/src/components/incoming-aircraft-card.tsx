import { allowsOtherLiveSources, distanceM, type FlightStatusReport, type IncomingAircraft } from '@planar/shared';
import { useFocusEffect } from 'expo-router';
import type { TFunction } from 'i18next';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator } from 'react-native';
import { SheetRow, SheetSection } from '@/components/kit/flight-sheet';
import type { FlightRow } from '@/db/flights';
import { loadIncomingAircraft } from '@/providers/incoming-aircraft';
import { useTheme } from '@/theme/use-theme';

/** Positions older than this are not shown as current. */
const STALE_AFTER_S = 900;

function isNearDeparture(date: string): boolean {
  const [year, month, day] = date.split('-').map(Number);
  const departure = new Date(year!, month! - 1, day!).getTime();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return departure >= today.getTime() && departure <= today.getTime() + 86_400_000;
}

const LEFT_STATUSES = new Set<FlightStatusReport['status']>(['departed', 'airborne', 'landed', 'arrived', 'diverted', 'cancelled']);

/**
 * The incoming aircraft only matters until the flight leaves: after that it is the flight itself,
 * and once it has landed no position is expected.
 */
function hasLeft(report: FlightStatusReport | null | undefined, now: number): boolean {
  if (!report) return false;
  if (LEFT_STATUSES.has(report.status)) return true;
  const departure = Date.parse(report.departure.gateTime.actual ?? report.departure.gateTime.estimated ?? report.departure.gateTime.scheduled ?? '');
  return Number.isFinite(departure) && departure <= now;
}

function positionAge(seconds: number | null, t: TFunction): string {
  if (seconds === null) return t('incoming.unknownAge');
  if (seconds < 60) return t('incoming.justSeen');
  if (seconds < 3600) return t('incoming.minutesAgo', { count: Math.floor(seconds / 60) });
  return t('incoming.hoursAgo', { count: Math.floor(seconds / 3600) });
}

/** Where the aircraft due to operate today's flight is now, from public ADS-B data (never stored). */
export function IncomingAircraftCard({ flight, report }: { flight: FlightRow; report: FlightStatusReport | null | undefined }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [now, setNow] = useState<number | null>(null);
  const [found, setFound] = useState<IncomingAircraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const registration = report?.aircraft?.registration;
  const blockedByProvider = !allowsOtherLiveSources(report);
  // A position loaded before the status came from FlightAware is hidden too.
  const aircraft = blockedByProvider ? null : found;
  const statusSaysLeft = report ? LEFT_STATUSES.has(report.status) : false;

  const refresh = useCallback(async () => {
    if (!registration || blockedByProvider || !isNearDeparture(flight.departure_date) || hasLeft(report, Date.now())) return;
    setBusy(true);
    setError(false);
    try {
      setFound(await loadIncomingAircraft(registration));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }, [blockedByProvider, flight.departure_date, registration, report]);

  useFocusEffect(
    useCallback(() => {
      if (!registration || blockedByProvider || !isNearDeparture(flight.departure_date) || statusSaysLeft) return;
      setNow(Date.now());
      void refresh();
      const timer = setInterval(() => setNow(Date.now()), 15_000);
      return () => clearInterval(timer);
    }, [blockedByProvider, flight.departure_date, refresh, registration, statusSaysLeft]),
  );

  if (!registration || !isNearDeparture(flight.departure_date) || statusSaysLeft) return null;
  if (now !== null && hasLeft(report, now)) return null;

  const ageSeconds = aircraft && now !== null
    ? Math.max(0, (aircraft.positionAgeSeconds ?? 0) + (now - aircraft.fetchedAt) / 1000)
    : null;
  const fresh = aircraft && ageSeconds !== null && ageSeconds <= STALE_AFTER_S ? aircraft : null;
  const km = fresh ? Math.round(distanceM({ lat: fresh.latitude, lon: fresh.longitude }, { lat: flight.dep_lat, lon: flight.dep_lon }) / 1000) : null;

  const subtitle = [registration, aircraft?.type, aircraft?.callsign ? t('incoming.callsign', { callsign: aircraft.callsign }) : null].filter(Boolean).join(' · ');
  const icon = { ios: 'airplane.arrival', fallback: '✈' } as const;

  return (
    <SheetSection
      title={t('incoming.title')}
      footer={t('incoming.attribution')}
      accessory={busy ? <ActivityIndicator size="small" accessibilityLabel={t('incoming.loading')} /> : null}
    >
      {blockedByProvider ? (
        <SheetRow key="blocked" icon={icon} label={subtitle} subtitle={t('incoming.flightAwareUnavailable')} />
      ) : error ? (
        <SheetRow
          key="error"
          icon={{ ios: 'exclamationmark.triangle.fill', fallback: '⚠', color: colors.warning }}
          label={t('incoming.error')}
          subtitle={subtitle}
        />
      ) : fresh ? (
        <SheetRow
          key="distance"
          icon={{ ...icon, color: colors.accent }}
          label={t('incoming.distance', { km: km?.toLocaleString(i18n.language) })}
          subtitle={subtitle}
        />
      ) : aircraft ? (
        <SheetRow key="stale" icon={icon} label={subtitle} subtitle={t('incoming.stale', { age: positionAge(ageSeconds, t) })} />
      ) : !busy ? (
        <SheetRow key="none" icon={icon} label={subtitle} subtitle={t('incoming.notFound')} />
      ) : (
        <SheetRow key="loading" icon={icon} label={subtitle} subtitle={t('incoming.loading')} />
      )}
      {fresh && fresh.altitudeFt !== null ? (
        <SheetRow
          key="altitude"
          icon={{ ios: 'arrow.up.right', fallback: '↗' }}
          label={t('settings.altitude')}
          value={t('incoming.altitude', { feet: Math.round(fresh.altitudeFt).toLocaleString(i18n.language) })}
        />
      ) : null}
      {fresh && fresh.groundSpeedKt !== null ? (
        <SheetRow
          key="speed"
          icon={{ ios: 'speedometer', fallback: '◔' }}
          label={t('inflight.groundSpeed')}
          value={`${Math.round(fresh.groundSpeedKt).toLocaleString(i18n.language)} ${t('units.kt')}`}
        />
      ) : null}
      {fresh ? (
        <SheetRow
          key="position"
          icon={{ ios: 'location', fallback: '⌖' }}
          label={t('incoming.position', { lat: fresh.latitude.toFixed(2), lon: fresh.longitude.toFixed(2), age: positionAge(ageSeconds, t) })}
        />
      ) : null}
    </SheetSection>
  );
}
