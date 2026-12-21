import { Camera, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { convertAltitude, convertSpeed, formatDuration, unwrapLongitudes, type TrackPoint } from '@planar/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';
import { formatKm, formatMegabytes } from '@/components/format';
import { Stat, statGrid } from '@/components/stat';
import { AppText, Card, PrimaryButton } from '@/components/ui';
import { deleteTrack, getLoggedTrack, loadPoints, type LoggedTrack } from '@/db/tracks';
import { shareTrack } from '@/logbook/export';
import { countriesForTracks } from '@/logbook/countries';
import { timezonesForTracks } from '@/db/timezones';
import { summaryOf } from '@/logbook/summaries';
import { pathBounds, routeGeoJSON } from '@/map/route';
import { useBasemap } from '@/map/use-basemap';
import { useSettings } from '@/settings/store';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import type { TrackSummary } from '@planar/stats';
import { useTabBarClearance } from '@/components/tab-clearance';
import { deleteRaw, rawSize, shareRaw } from '@/tracking/recorder';
import { startReplay } from '@/tracking/replay';
import { SPEEDUPS } from '@/tracking/simulator';

export default function TrackScreen() {
  const clearance = useTabBarClearance();
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { speedUnit, altitudeUnit } = useSettings();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { style } = useBasemap();
  const [data, setData] = useState<{ track: LoggedTrack; points: TrackPoint[]; stats: TrackSummary } | null | undefined>(undefined);
  const [countryState, setCountryState] = useState<
    | { trackId: string; status: 'ready'; names: string[] }
    | { trackId: string; status: 'unavailable' }
    | null
  >(null);
  const [timezoneState, setTimezoneState] = useState<
    | { trackId: string; status: 'ready'; zones: string[] }
    | { trackId: string; status: 'unavailable' }
    | null
  >(null);
  /** Size of the track's raw sensor recording (J1e), null when it has none. */
  const [raw, setRaw] = useState<number | null>(null);

  useEffect(() => {
    void (async () => {
      const track = await getLoggedTrack(id);
      if (!track) return setData(null);
      const [points, stats] = await Promise.all([loadPoints(id), summaryOf(track)]);
      setData({ track, points, stats });
      setRaw(rawSize(id));
    })();
  }, [id]);

  useEffect(() => {
    if (!data) return;
    let active = true;
    void countriesForTracks([data.track.id]).then(
      (byTrack) => {
        if (active) {
          setCountryState({
            trackId: data.track.id,
            status: 'ready',
            names: (byTrack.get(data.track.id) ?? []).map(({ name }) => name),
          });
        }
      },
      () => {
        if (active) setCountryState({ trackId: data.track.id, status: 'unavailable' });
      },
    );
    return () => {
      active = false;
    };
  }, [data]);

  useEffect(() => {
    if (!data) return;
    let active = true;
    void timezonesForTracks([data.track.id]).then(
      (byTrack) => {
        if (active) {
          setTimezoneState({
            trackId: data.track.id,
            status: 'ready',
            zones: (byTrack.get(data.track.id) ?? []).map(({ tzid }) => tzid),
          });
        }
      },
      () => {
        if (active) setTimezoneState({ trackId: data.track.id, status: 'unavailable' });
      },
    );
    return () => {
      active = false;
    };
  }, [data]);

  // Continuous longitudes, so a transpacific track does not cross the whole map.
  const path = useMemo(() => (data && data.points.length > 1 ? unwrapLongitudes(data.points) : null), [data]);
  const line = useMemo(() => (path ? routeGeoJSON(path) : null), [path]);
  const bounds = useMemo(() => (path ? pathBounds(path) : null), [path]);

  if (data === undefined) return <ActivityIndicator style={styles.fill} />;
  if (data === null) {
    return (
      <View style={[styles.fill, styles.center]}>
        <AppText>{t('logbook.notFound')}</AppText>
      </View>
    );
  }
  const { track, stats } = data;
  const countryDisplay = countryState?.trackId === track.id ? countryState : { status: 'loading' as const };
  const timezoneDisplay = timezoneState?.trackId === track.id ? timezoneState : { status: 'loading' as const };
  const nf = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 0 });
  const title = track.dep_code && track.arr_code ? `${track.dep_code} → ${track.arr_code}` : t('logbook.unknownRoute');
  const exportFormats = [
    { format: 'gpx' as const, label: t('logbook.exportGpx'), accessibleFormat: 'GPX' },
    { format: 'kml' as const, label: t('logbook.exportKml'), accessibleFormat: 'KML' },
    { format: 'csv' as const, label: t('logbook.exportCsv'), accessibleFormat: 'CSV' },
  ];
  const confirmDelete = () =>
    Alert.alert(t('logbook.deleteConfirm'), undefined, [
      { text: t('logbook.cancel'), style: 'cancel' },
      {
        text: t('logbook.delete'),
        style: 'destructive',
        onPress: () =>
          void deleteTrack(track.id)
            .then(() => deleteRaw(track.id))
            .then(() => router.back()),
      },
    ]);
  const fail = (e: unknown) => Alert.alert(t('logbook.rawError'), e instanceof Error ? e.message : String(e));
  const replay = (speedup: number) =>
    void startReplay(track.id, track.flight_id, speedup).then((result) => {
      if (result === 'started') router.navigate('/inflight');
      else if (result === 'busy') Alert.alert(t('logbook.replayBusy'));
      else Alert.alert(t('logbook.replayEmpty'));
    }, fail);

  return (
    <>
      <Stack.Screen options={{ title }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[styles.content, clearance]}>
        {style && line && bounds ? (
          <View style={styles.map} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Map style={StyleSheet.absoluteFill} mapStyle={style} logo={false} attribution compass={false}>
              <Camera initialViewState={{ bounds, padding: { top: 30, right: 30, bottom: 30, left: 30 } }} />
              <GeoJSONSource id="track" data={line}>
                <Layer
                  id="track-line"
                  type="line"
                  layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                  paint={{ 'line-color': track.simulated ? colors.estimated : colors.accent, 'line-width': 3 }}
                />
              </GeoJSONSource>
            </Map>
          </View>
        ) : null}
        <Card style={styles.card}>
          <View style={statGrid}>
            <Stat label={t('logbook.distance')} value={formatKm(stats.distanceM, i18n.language)} />
            <Stat label={t('logbook.airborne')} value={formatDuration(stats.airborneS / 60)} />
            <Stat
              label={t('logbook.maxAltitude')}
              value={stats.maxAltitudeM === null ? '—' : `${nf.format(convertAltitude(stats.maxAltitudeM, altitudeUnit))} ${t(`units.${altitudeUnit}`)}`}
            />
            <Stat
              label={t('logbook.maxSpeed')}
              value={stats.maxGroundSpeedMps === null ? '—' : `${nf.format(convertSpeed(stats.maxGroundSpeedMps, speedUnit))} ${t(`units.${speedUnit}`)}`}
            />
            <Stat label={t('logbook.duration')} value={formatDuration(stats.durationS / 60)} />
            <Stat label={t('logbook.points')} value={nf.format(stats.points)} />
          </View>
        </Card>
        <Card style={styles.card}>
          <AppText variant="caption" muted>
            {t('logbook.countriesTitle')}
          </AppText>
          {countryDisplay.status === 'loading' ? (
            <View style={styles.countryLoading}>
              <ActivityIndicator size="small" color={colors.accent} />
              <AppText variant="callout" muted>{t('logbook.countriesLoading')}</AppText>
            </View>
          ) : countryDisplay.status === 'unavailable' ? (
            <AppText variant="callout" muted>{t('logbook.countriesUnavailable')}</AppText>
          ) : countryDisplay.names.length === 0 ? (
            <AppText variant="callout" muted>{t('logbook.countriesNone')}</AppText>
          ) : (
            <View style={styles.countryList}>
              {countryDisplay.names.map((name, index) => (
                <AppText key={`${index}:${name}`} variant="body">{name}</AppText>
              ))}
            </View>
          )}
        </Card>
        <Card style={styles.card}>
          <AppText variant="caption" muted>
            {t('logbook.timezonesTitle')}
          </AppText>
          {timezoneDisplay.status === 'loading' ? (
            <View style={styles.countryLoading}>
              <ActivityIndicator size="small" color={colors.accent} />
              <AppText variant="callout" muted>{t('logbook.timezonesLoading')}</AppText>
            </View>
          ) : timezoneDisplay.status === 'unavailable' ? (
            <AppText variant="callout" muted>{t('logbook.timezonesUnavailable')}</AppText>
          ) : timezoneDisplay.zones.length === 0 ? (
            <AppText variant="callout" muted>{t('logbook.timezonesNone')}</AppText>
          ) : (
            <View style={styles.countryList}>
              {timezoneDisplay.zones.map((zone, index) => (
                <AppText key={`${index}:${zone}`} variant="body">{zone}</AppText>
              ))}
            </View>
          )}
        </Card>
        <Card style={styles.card}>
          <AppText variant="caption" muted>
            {t('logbook.dilation')}
          </AppText>
          <AppText variant="headline">
            {t('logbook.dilationValue', { sign: stats.timeDilationS >= 0 ? '+' : '−', nanoseconds: nf.format(Math.abs(stats.timeDilationS) * 1e9) })}
          </AppText>
          <AppText variant="callout" muted>
            {t('logbook.dilationHow')}
          </AppText>
        </Card>
        <Card style={styles.card}>
          <AppText variant="caption" muted>
            {t('logbook.exportTitle')}
          </AppText>
          <View style={styles.exports}>
            {exportFormats.map(({ format, label, accessibleFormat }) => (
              <PrimaryButton
                key={format}
                style={[styles.flex, styles.exportFormat]}
                accessibilityLabel={t('logbook.exportFormatA11y', { format: accessibleFormat })}
                label={label}
                onPress={() => void shareTrack(data.points, title, format)}
              />
            ))}
          </View>
        </Card>
        {raw !== null ? (
          <Card style={styles.card}>
            <AppText variant="caption" muted>
              {t('logbook.rawTitle')}
            </AppText>
            <AppText variant="headline">{formatMegabytes(raw, i18n.language)}</AppText>
            <AppText variant="callout" muted>
              {t('logbook.rawHow')}
            </AppText>
            <PrimaryButton label={t('logbook.exportRaw')} onPress={() => void shareRaw(track.id, title).catch(fail)} />
            <AppText variant="callout" muted>
              {t('logbook.replayHint')}
            </AppText>
            <View style={styles.exports}>
              {SPEEDUPS.map((n) => (
                <PrimaryButton
                  key={n}
                  style={styles.flex}
                  label={`×${n}`}
                  accessibilityLabel={t('logbook.replay', { n })}
                  onPress={() => replay(n)}
                />
              ))}
            </View>
          </Card>
        ) : null}
        <PrimaryButton label={t('logbook.delete')} tone="danger" onPress={confirmDelete} />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { padding: spacing.lg, gap: spacing.md },
  map: { height: 260, borderRadius: radius.md, overflow: 'hidden' },
  card: { gap: spacing.sm },
  countryLoading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  countryList: { gap: spacing.xs },
  exports: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
  exportFormat: { paddingHorizontal: spacing.sm },
});
