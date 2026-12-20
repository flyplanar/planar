import { GeoJSONSource, Layer, type FilterSpecification } from '@maplibre/maplibre-react-native';
import type { AirportPlan } from '@planar/shared';
import { useEffect, useState } from 'react';
import { loadAirportPlan } from '@/packs/airport-plan';
import { useTheme } from '@/theme/use-theme';

/** Stored OpenStreetMap plans of the given airports (missing ones are skipped). */
/** `version`: any value that changes when the plans may have been (re)downloaded. */
export function useAirportPlans(idents: readonly string[], version?: unknown): { ident: string; plan: AirportPlan }[] {
  const [plans, setPlans] = useState<{ ident: string; plan: AirportPlan }[]>([]);
  const key = idents.join(',');
  useEffect(() => {
    let cancelled = false;
    void Promise.all(key.split(',').filter(Boolean).map(async (ident) => ({ ident, plan: await loadAirportPlan(ident) }))).then(
      (all) => !cancelled && setPlans(all.filter((p): p is { ident: string; plan: AirportPlan } => p.plan !== null)),
    );
    return () => {
      cancelled = true;
    };
  }, [key, version]);
  return plans;
}

/** Features of these aeroway kinds, optionally of one geometry type and with a property. */
function only(kinds: string[], geometry?: 'Point' | 'LineString', has?: string): FilterSpecification {
  const parts: unknown[] = [['in', ['get', 'aeroway'], ['literal', kinds]]];
  if (geometry) parts.push(['==', ['geometry-type'], geometry]);
  if (has) parts.push(['has', has]);
  return (parts.length === 1 ? parts[0] : ['all', ...parts]) as FilterSpecification;
}

/** Runways, taxiways, aprons, terminals and gates, visible from zoom 11. */
export function AirportPlanLayers({ plans }: { plans: readonly { ident: string; plan: AirportPlan }[] }) {
  const { colors } = useTheme();
  return (
    <>
      {plans.map(({ ident, plan }) => {
        const id = `plan-${ident}`;
        return (
          <GeoJSONSource key={id} id={id} data={plan as unknown as GeoJSON.FeatureCollection}>
            <Layer id={`${id}-apron`} type="fill" minzoom={11} filter={only(['apron'])} paint={{ 'fill-color': colors.surfaceMuted, 'fill-opacity': 0.9 }} />
            <Layer
              id={`${id}-building`}
              type="fill"
              minzoom={12}
              filter={only(['terminal', 'hangar'])}
              paint={{ 'fill-color': colors.border, 'fill-outline-color': colors.textMuted }}
            />
            <Layer
              id={`${id}-taxiway`}
              type="line"
              minzoom={12}
              filter={only(['taxiway', 'taxilane'])}
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{
                'line-color': colors.warning,
                'line-opacity': 0.7,
                'line-width': ['interpolate', ['exponential', 2], ['zoom'], 12, 1, 16, 8, 18, 30],
              }}
            />
            <Layer
              id={`${id}-runway`}
              type="line"
              minzoom={11}
              filter={only(['runway'], 'LineString')}
              paint={{ 'line-color': colors.textMuted, 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 11, 3, 16, 40, 18, 150] }}
            />
            <Layer
              id={`${id}-stand`}
              type="line"
              minzoom={15}
              filter={only(['parking_position'], 'LineString')}
              paint={{ 'line-color': colors.textMuted, 'line-width': 1 }}
            />
            <Layer
              id={`${id}-gate`}
              type="symbol"
              minzoom={15}
              filter={only(['gate', 'parking_position'], 'Point', 'ref')}
              layout={{ 'text-field': ['get', 'ref'], 'text-font': ['noto-sans-medium'], 'text-size': 11 }}
              paint={{ 'text-color': colors.text, 'text-halo-color': colors.background, 'text-halo-width': 1.2 }}
            />
            <Layer
              id={`${id}-terminal-name`}
              type="symbol"
              minzoom={14}
              filter={only(['terminal'], undefined, 'name')}
              layout={{ 'text-field': ['get', 'name'], 'text-font': ['noto-sans-medium'], 'text-size': 12 }}
              paint={{ 'text-color': colors.text, 'text-halo-color': colors.background, 'text-halo-width': 1.2 }}
            />
          </GeoJSONSource>
        );
      })}
    </>
  );
}
