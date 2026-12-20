import { useEffect, useState } from 'react';
import { SettingsForm, type DataStatus } from '@/components/settings-form';
import { getAirportStats } from '@/db/airports';
import { ensureOfflineMap } from '@/map/offline-assets';

export default function SettingsScreen() {
  const [status, setStatus] = useState<DataStatus>({ airports: null, runways: null, mapReady: false });
  useEffect(() => {
    getAirportStats()
      .then((s) => setStatus((prev) => ({ ...prev, airports: s.airports, runways: s.runways })))
      .catch(() => undefined);
    ensureOfflineMap()
      .then(() => setStatus((prev) => ({ ...prev, mapReady: true })))
      .catch(() => undefined);
  }, []);
  return <SettingsForm status={status} />;
}
