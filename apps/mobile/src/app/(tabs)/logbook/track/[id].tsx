import { Camera, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { convertAltitude, convertSpeed, formatDuration, unwrapLongitudes, type TrackPoint } from '@planar/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';
import { formatKm, formatMegabytes } from '@/components/format';
import { Stat, statGrid } from '@/components/stat';
import { AppText, Card, PrimaryButton } from '@/components/ui';
import { deleteTrack, getLoggedTrack, loadBatterySamples, loadPoints, type LoggedTrack } from '@/db/tracks';
import { shareTrack } from '@/logbook/export';
import { summaryOf } from '@/logbook/summaries';
import { pathBounds, routeGeoJSON } from '@/map/route';
import { useBasemap } from '@/map/use-basemap';
import { useSettings } from '@/settings/store';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import {
  batteryDrainPerHour,
  countriesAlongPath,
  NATURAL_EARTH_COUNTRIES,
  simplifyPath,
  timeZonesAlongPath,
  type TrackSummary,
} from '@planar/stats';
import { useTabBarClearance } from '@/components/tab-clearance';
import { deleteRaw, rawSize, shareRaw } from '@/tracking/recorder';
import { startReplay } from '@/tracking/replay';
import { SPEEDUPS } from '@/tracking/simulator';

interface TrackDetail {
  track: LoggedTrack;
  points: TrackPoint[];
  stats: TrackSummary;
  batteryDrain: number | null;
  /** ISO 3166-1 alpha-2 codes crossed, in route order. */
  countries: string[];
  timeZones: string[];
}

const COUNTRY_NAMES: Readonly<Record<string, string>> = Object.fromEntries(NATURAL_EARTH_COUNTRIES.map((country) => [country.code, country.name]));

/** Regional-indicator flag for an ISO 3166-1 alpha-2 code, or an empty string for other codes. */
function countryFlag(code: string): string {
  return /^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65)) : '';
}

/** Localized country name when the runtime provides region display names, else the bundled Natural Earth name. */
function countryName(code: string, language: string): string {
  try {
    const displayNames = (Intl as { DisplayNames?: new (locales: string[], options: { type: 'region' }) => { of(code: string): string | undefined } })
      .DisplayNames;
    const localized = displayNames ? new displayNames([language], { type: 'region' }).of(code) : undefined;
    if (localized && localized !== code) return localized;
  } catch {
    // Fall back to the bundled name below.
  }
  return COUNTRY_NAMES[code] ?? code;
}

export default function TrackScreen() {
  const clearance = useTabBarClearance();
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { speedUnit, altitudeUnit } = useSettings();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { style } = useBasemap();
  const [data, setData] = useState<TrackDetail | null | undefined>(undefined);
  /** Size of the track's raw sensor recording (J1e), null when it has none. */
  const [raw, setRaw] = useState<number | null>(null);

  useEffect(() => {
    void (async () => {
      const track = await getLoggedTrack(id);
      if (!track) return setData(null);
      const [points, stats, batterySamples] = await Promise.all([loadPoints(id), summaryOf(track), loadBatterySamples(id)]);
      // Offline bundled lookups on a lightly simplified path: fast, and the same path the logbook uses.
      const route = simplifyPath(points, 0.1);
      setData({
        track,
        points,
        stats,
        batteryDrain: batteryDrainPerHour(batterySamples),
        countries: countriesAlongPath(route, NATURAL_EARTH_COUNTRIES),
        timeZones: timeZonesAlongPath(route),
      });
      setRaw(rawSize(id));
    })();
  }, [id]);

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
  const { track, stats, batteryDrain, timeZones } = data;
  const countries = data.countries.map((code) => ({ code, name: countryName(code, i18n.language), flag: countryFlag(code) }));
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
            <Stat label={t('logbook.batteryUsage')} value={batteryDrain === null ? '—' : `${nf.format(batteryDrain)} %/h`} />
          </View>
        </Card>
        <Card style={styles.card}>
          <AppText variant="caption" muted>
            {t('logbook.countriesTitle')}
          </AppText>
          {countries.length === 0 ? (
            <AppText variant="callout" muted>{t('logbook.countriesNone')}</AppText>
          ) : (
            <View style={styles.chips}>
              {countries.map((country) => (
                <View
                  key={country.code}
                  accessible
                  accessibilityLabel={country.name}
                  style={[styles.chip, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
                >
                  {country.flag ? (
                    <AppText accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{country.flag}</AppText>
                  ) : null}
                  <AppText variant="callout">{country.name}</AppText>
                </View>
              ))}
            </View>
          )}
        </Card>
        <Card style={styles.card}>
          <AppText variant="caption" muted>
            {t('logbook.timezonesTitle')}
          </AppText>
          {timeZones.length === 0 ? (
            <AppText variant="callout" muted>{t('logbook.timezonesNone')}</AppText>
          ) : (
            <View style={styles.zoneList}>
              {timeZones.map((zone) => (
                <AppText key={zone} variant="body" selectable>
                  {zone.replaceAll('_', ' ')}
                </AppText>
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  zoneList: { gap: spacing.xs },
  exports: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
  exportFormat: { paddingHorizontal: spacing.sm },
});
