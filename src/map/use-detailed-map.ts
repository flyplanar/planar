import type { AirportPlan } from '@planar/shared';
import { useNetworkState } from 'expo-network';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getAirportsAround } from '@/db/airports';
import { loadAirportPlan } from '@/packs/airport-plan';
import { refreshAirportPlan } from '@/packs/run';
import { DETAIL_MAX_ZOOM } from './detail-style';

/** Closest zoom of the bundled world map, the only one offline. */
const OFFLINE_MAX_ZOOM = 8;
/** A short loss of network keeps the detailed map: its visited tiles are still in memory. */
const OFFLINE_DELAY_MS = 10_000;
/** Close enough to be looking at an airport, not at its region. */
const PLAN_ZOOM = 12.5;
/** Degrees of latitude (about 4.5 km): the reference point of a large airport can be far from its terminals. */
const PLAN_REACH = 0.04;
/** Time spent over an airport before asking for its plan, so that crossing it costs nothing. */
const SETTLE_MS = 700;
/** Plans kept on the map at once. */
const MAX_PLANS = 3;

function useOnline(): boolean {
  const { isConnected, isInternetReachable } = useNetworkState();
  // Unknown for an instant at launch.
  const reachable = isConnected !== false && isInternetReachable !== false;
  const [online, setOnline] = useState(true);
  useEffect(() => {
    if (reachable === online) return;
    const timer = setTimeout(() => setOnline(reachable), reachable ? 0 : OFFLINE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [online, reachable]);
  return online;
}

type Region = { center: readonly number[]; zoom: number };

/**
 * Close-up view of a map: online it can be zoomed down to the gates, and the plan of the airport
 * looked at is fetched, then kept on the device like those of the flights.
 */
export function useDetailedMap() {
  const online = useOnline();
  const [plans, setPlans] = useState<{ ident: string; plan: AirportPlan }[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mounted = useRef(true);
  const shownIdents = useRef<string[]>([]);
  useEffect(() => {
    shownIdents.current = plans.map((p) => p.ident);
  }, [plans]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(timer.current);
    };
  }, []);

  const onRegion = useCallback(
    ({ center, zoom }: Region) => {
      clearTimeout(timer.current);
      if (!online || zoom < PLAN_ZOOM) return;
      timer.current = setTimeout(() => {
        const show = (ident: string, plan: AirportPlan | null) => {
          if (plan && mounted.current) setPlans((shown) => [{ ident, plan }, ...shown.filter((p) => p.ident !== ident)].slice(0, MAX_PLANS));
        };
        void (async () => {
          const [airport] = await getAirportsAround({ lat: center[1]!, lon: center[0]! }, PLAN_REACH, 1);
          if (!airport) return;
          // Moving around the same airport does not read its plan again.
          if (!shownIdents.current.includes(airport.ident)) show(airport.ident, await loadAirportPlan(airport.ident));
          show(airport.ident, await refreshAirportPlan(airport));
        })().catch(() => undefined);
      }, SETTLE_MS);
    },
    [online],
  );

  // A single source, always on the map: layers added later would cover the routes.
  const plan = useMemo<AirportPlan>(() => ({ type: 'FeatureCollection', features: plans.flatMap((p) => p.plan.features) }), [plans]);
  return { online, maxZoom: online ? DETAIL_MAX_ZOOM : OFFLINE_MAX_ZOOM, plans: useMemo(() => [{ ident: 'close-up', plan }], [plan]), onRegion };
}
