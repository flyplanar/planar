import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { localDateString } from '@planar/shared';
import { useBackupActivity } from '@/backup/activity';
import { getBackupMeta } from '@/backup/storage';
import { listFlights } from '@/db/flights';
import { listEndedTracks } from '@/db/tracks';
import { getPlanarInstanceCredentials, type PlanarInstanceCredentials } from '@/providers/instance';
import { fetchInstanceOverview, instanceProblem, pingInstance, type InstanceOverview } from '@/providers/instance-overview';

const PING_MS = 2000;
/** Response times kept on the chart: a bit less than a minute. */
export const PINGS = 24;

export interface PhoneData {
  flightIds: string[];
  trackIds: string[];
}

/** Everything on the instance screen, kept fresh while it is in front. `credentials` is undefined while loading. */
export function useInstanceDashboard() {
  const [credentials, setCredentials] = useState<PlanarInstanceCredentials | null | undefined>(undefined);
  const [phone, setPhone] = useState<PhoneData | null>(null);
  const [overview, setOverview] = useState<InstanceOverview | null>(null);
  const [pings, setPings] = useState<number[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  /** Each finished backup or restore reads both sides again. */
  const runs = useBackupActivity((activity) => activity.runs);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      let timer: ReturnType<typeof setTimeout> | undefined;

      const readPhone = async () => {
        const [{ upcoming, past }, tracks] = await Promise.all([listFlights(localDateString(new Date())), listEndedTracks()]);
        // Simulated flights stay on the phone: they are not part of what an instance keeps.
        if (active) setPhone({ flightIds: [...past, ...upcoming].map((flight) => flight.id), trackIds: tracks.filter((track) => !track.simulated).map((track) => track.id) });
      };

      const watch = async () => {
        const saved = await getPlanarInstanceCredentials().catch(() => null);
        if (!active) return;
        const meta = saved ? await getBackupMeta().catch(() => null) : null;
        if (!active) return;
        setCredentials(saved);
        setLastSyncedAt(meta && meta.instance_url === saved?.url ? meta.last_synced_at : null);
        if (!saved) {
          setOverview(null);
          setPings([]);
          return;
        }
        let state: InstanceOverview['state'] | null = null;
        const beat = async () => {
          const ms = await pingInstance(saved.url);
          if (!active) return;
          if (ms === null) {
            if (state !== 'untrusted') state = await instanceProblem(saved.url);
            if (!active) return;
            setOverview({ state });
          } else {
            setPings((old) => [...old, ms].slice(-PINGS));
            // First answer, or back after an outage: ask what the instance has.
            if (state === null || state === 'unreachable' || state === 'untrusted') {
              const next = await fetchInstanceOverview(saved);
              if (!active) return;
              state = next.state;
              setOverview(next);
            }
          }
          timer = setTimeout(() => void beat(), PING_MS);
        };
        await beat();
      };

      void readPhone().catch(() => undefined);
      void watch();
      return () => {
        active = false;
        clearTimeout(timer);
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- `runs` is what asks for a new reading
    }, [runs]),
  );

  const forget = () => {
    setCredentials(null);
    setOverview(null);
    setPings([]);
  };
  return { credentials, phone, overview, pings, lastSyncedAt, forget };
}
