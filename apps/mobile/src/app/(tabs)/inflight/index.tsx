import { Camera, GeoJSONSource, Layer, Map, type StyleSpecification } from '@maplibre/maplibre-react-native';
import { M_PER_FT, pressureAltitudeM } from '@planar/flight-engine';
import { compassPoint, convertAltitude, convertSpeed } from '@planar/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Readout } from '@/components/readout';
import { AppText, Card, PrimaryButton } from '@/components/ui';
import { getPavedRunways } from '@/db/airports';
import { ensureOfflineMap } from '@/map/offline-assets';
import { runwaysToGeoJSON } from '@/map/runways';
import { buildBasemapStyle } from '@/map/style';
import { useSettings } from '@/settings/store';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { acquireBarometer } from '@/tracking/barometer';
import { startTracking, stopTracking } from '@/tracking/controller';
import { useTracking } from '@/tracking/store';

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

function useBasemap(): { style: StyleSpecification | null; error: string | null } {
  const { scheme } = useTheme();
  const { i18n } = useTranslation();
  const [state, setState] = useState<{ style: StyleSpecification | null; error: string | null }>({ style: null, error: null });
  useEffect(() => {
    let cancelled = false;
    ensureOfflineMap()
      .then((m) => !cancelled && setState({ style: buildBasemapStyle(m, scheme, i18n.language), error: null }))
      .catch((e: unknown) => !cancelled && setState({ style: null, error: e instanceof Error ? e.message : String(e) }));
    return () => {
      cancelled = true;
    };
  }, [scheme, i18n.language]);
  return state;
}

function useRunways(): GeoJSON.FeatureCollection {
  const [data, setData] = useState<GeoJSON.FeatureCollection>(EMPTY);
  useEffect(() => {
    getPavedRunways()
      .then((rows) => setData(runwaysToGeoJSON(rows)))
      .catch(() => undefined);
  }, []);
  return data;
}

export default function InFlightScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { style, error: mapError } = useBasemap();
  const runways = useRunways();
  const { speedUnit, altitudeUnit } = useSettings();
  const { status, error, points, last, pressureHpa } = useTracking();

  // Live cabin pressure while this screen is visible, even before tracking starts.
  useFocusEffect(
    useCallback(() => {
      let release: (() => void) | undefined;
      let active = true;
      void acquireBarometer().then((r) => (active ? (release = r) : r()));
      return () => {
        active = false;
        release?.();
      };
    }, []),
  );

  const nf = useMemo(() => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 0 }), [i18n.language]);
  const nf1 = useMemo(() => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }), [i18n.language]);
  const dash = '—';

  const trackLine = useMemo<GeoJSON.FeatureCollection>(
    () =>
      points.length < 2
        ? EMPTY
        : {
            type: 'FeatureCollection',
            features: [
              { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: points.map((p) => [p.lon, p.lat]) } },
            ],
          },
    [points],
  );
  const position = useMemo<GeoJSON.FeatureCollection>(
    () =>
      last
        ? {
            type: 'FeatureCollection',
            features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [last.lon, last.lat] } }],
          }
        : EMPTY,
    [last],
  );

  const cabinAltM = pressureHpa ? pressureAltitudeM(pressureHpa) : null;
  const tracking = status === 'tracking';

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      {style ? (
        <Map style={StyleSheet.absoluteFill} mapStyle={style} logo={false} attribution compass={false}>
          <Camera
            initialViewState={{ center: [2.35, 48.85], zoom: 3 }}
            {...(tracking && last ? { center: [last.lon, last.lat] as [number, number], duration: 800 } : {})}
          />
          <GeoJSONSource id="runways" data={runways}>
            <Layer id="runways-fill" type="fill" minzoom={8} paint={{ 'fill-color': colors.textMuted, 'fill-opacity': 0.85 }} />
          </GeoJSONSource>
          <GeoJSONSource id="track" data={trackLine}>
            <Layer
              id="track-line"
              type="line"
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{ 'line-color': colors.accent, 'line-width': 3 }}
            />
          </GeoJSONSource>
          <GeoJSONSource id="position" data={position}>
            <Layer
              id="position-dot"
              type="circle"
              paint={{
                'circle-radius': 7,
                'circle-color': colors.accent,
                'circle-stroke-color': colors.surface,
                'circle-stroke-width': 2,
              }}
            />
          </GeoJSONSource>
        </Map>
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          {mapError ? (
            <AppText style={{ color: colors.danger }}>{t('inflight.mapError', { message: mapError })}</AppText>
          ) : (
            <>
              <ActivityIndicator />
              <AppText muted>{t('inflight.mapLoading')}</AppText>
            </>
          )}
        </View>
      )}

      <View style={[styles.panelWrap, { paddingBottom: insets.bottom + spacing.xxl * 2 }]} pointerEvents="box-none">
        <Card style={styles.panel}>
          <ScrollView contentContainerStyle={styles.panelContent}>
            <View style={styles.statusRow}>
              <View
                style={[styles.chip, { backgroundColor: last ? colors.success : colors.surfaceMuted }]}
                accessibilityRole="text"
              >
                <AppText variant="caption" style={{ color: last ? colors.accentText : colors.textMuted }}>
                  {last ? t('inflight.gnss') : t('inflight.noFix')}
                </AppText>
              </View>
              <AppText variant="caption" muted>
                {t('inflight.points')} {nf.format(points.length)}
              </AppText>
            </View>
            <View style={styles.grid}>
              <Readout
                label={t('inflight.groundSpeed')}
                value={last?.groundSpeedMps != null ? nf.format(convertSpeed(last.groundSpeedMps, speedUnit)) : dash}
                unit={t(`units.${speedUnit}`)}
              />
              <Readout
                label={t('inflight.track')}
                value={last?.trackDeg != null ? `${nf.format(last.trackDeg)}° ${compassPoint(last.trackDeg)}` : dash}
              />
              <Readout
                label={t('inflight.altitude')}
                value={last?.altGnssM != null ? nf.format(convertAltitude(last.altGnssM, altitudeUnit)) : dash}
                unit={t(`units.${altitudeUnit}`)}
              />
              <Readout
                label={t('inflight.cabin')}
                value={cabinAltM !== null ? nf.format(convertAltitude(cabinAltM, altitudeUnit)) : dash}
                unit={t(`units.${altitudeUnit}`)}
              />
              <Readout label={t('inflight.pressure')} value={pressureHpa ? nf1.format(pressureHpa) : dash} unit="hPa" />
              <Readout
                label={t('inflight.accuracy')}
                value={last?.horizontalAccuracyM != null ? `±${nf.format(last.horizontalAccuracyM)}` : dash}
                unit="m"
              />
            </View>
            {error ? <AppText style={{ color: colors.danger }}>{error}</AppText> : null}
            <PrimaryButton
              label={tracking ? t('inflight.stop') : status === 'starting' ? t('inflight.starting') : t('inflight.start')}
              tone={tracking ? 'danger' : 'accent'}
              disabled={status === 'starting'}
              onPress={() => void (tracking ? stopTracking() : startTracking())}
            />
            <AppText variant="caption" muted>
              {t('inflight.cabinNote')} {t('inflight.windowTip')}
            </AppText>
            <AppText variant="caption" muted>
              {t('inflight.disclaimer')}
            </AppText>
            {cabinAltM !== null ? (
              <AppText variant="caption" muted accessibilityElementsHidden importantForAccessibility="no">
                ≈ {nf.format(cabinAltM / M_PER_FT)} ft
              </AppText>
            ) : null}
          </ScrollView>
        </Card>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.xl },
  panelWrap: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: spacing.md },
  panel: { maxHeight: '58%', borderRadius: radius.lg, padding: 0 },
  panelContent: { padding: spacing.lg, gap: spacing.md },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chip: { borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md, columnGap: spacing.lg },
});
