import { Camera, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { convertAltitude, convertSpeed, formatDuration, unwrapLongitudes, type TrackPoint } from '@planar/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';
import { formatKm, formatMegabytes } from '@/components/format';
import {
  LogbookActionRow,
  LogbookGroup,
  LogbookLinkRow,
  LogbookSectionFooter,
  LogbookSectionHeader,
  LogbookTextRow,
  LogbookValueRow,
} from '@/components/kit/logbook-list';
import { LogbookStatGrid, LogbookStatTile } from '@/components/kit/logbook-stats';
import { logbookIcons } from '@/components/kit/logbook-symbol';
import { AppText } from '@/components/ui';
import { deleteTrack, getLoggedTrack, loadBatterySamples, loadPoints, type LoggedTrack } from '@/db/tracks';
import { shareTrack } from '@/logbook/export';
import { summaryOf } from '@/logbook/summaries';
import { pathBounds, routeGeoJSON } from '@/map/route';
import { useBasemap } from '@/map/use-basemap';
import { useSettings } from '@/settings/store';
import { brand, routeColor, statusColor } from '@/theme/brand';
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
  const { colors, scheme } = useTheme();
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

  if (data === undefined) return <ActivityIndicator color={colors.accent} style={[styles.fill, { backgroundColor: colors.background }]} />;
  if (data === null) {
    return (
      <View style={[styles.fill, styles.center, { backgroundColor: colors.background }]}>
        <AppText muted>{t('logbook.notFound')}</AppText>
      </View>
    );
  }
  const { track, stats, batteryDrain, timeZones } = data;
  const countries = data.countries.map((code) => ({ code, name: countryName(code, i18n.language) }));
  // The flight's route colour, as on the globe and in the list; grey for simulations.
  const lineColor = track.simulated
    ? statusColor[scheme].unknown
    : track.dep_code && track.arr_code
      ? routeColor(track.dep_code, track.arr_code)
      : colors.accent;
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
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, clearance]}
        style={{ backgroundColor: colors.background }}
      >
        {style && line && bounds ? (
          <View style={styles.map} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Map style={StyleSheet.absoluteFill} mapStyle={style} logo={false} attribution compass={false}>
              <Camera initialViewState={{ bounds, padding: { top: 30, right: 30, bottom: 30, left: 30 } }} />
              <GeoJSONSource id="track" data={line}>
                <Layer
                  id="track-line"
                  type="line"
                  layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                  paint={{ 'line-color': lineColor, 'line-width': 3 }}
                />
              </GeoJSONSource>
            </Map>
          </View>
        ) : null}

        {track.simulated ? (
          <View style={[styles.simulated, { borderColor: colors.border }]}>
            <AppText variant="caption" muted>
              {t('logbook.simulated')}
            </AppText>
          </View>
        ) : null}

        <View style={styles.grid}>
          <LogbookStatGrid>
            <LogbookStatTile icon={logbookIcons.distance} label={t('logbook.statDistance')} value={formatKm(stats.distanceM, i18n.language)} />
            <LogbookStatTile icon={logbookIcons.airborne} label={t('logbook.airborne')} value={formatDuration(stats.airborneS / 60)} />
            <LogbookStatTile
              icon={logbookIcons.altitude}
              label={t('logbook.maxAltitude')}
              value={stats.maxAltitudeM === null ? '—' : `${nf.format(convertAltitude(stats.maxAltitudeM, altitudeUnit))} ${t(`units.${altitudeUnit}`)}`}
            />
            <LogbookStatTile
              icon={logbookIcons.speed}
              label={t('logbook.maxSpeed')}
              value={stats.maxGroundSpeedMps === null ? '—' : `${nf.format(convertSpeed(stats.maxGroundSpeedMps, speedUnit))} ${t(`units.${speedUnit}`)}`}
            />
          </LogbookStatGrid>
        </View>

        {track.flight_id ? (
          <LogbookGroup>
            <LogbookLinkRow
              href={{ pathname: '/logbook/flight/[id]', params: { id: track.flight_id } }}
              icon={logbookIcons.flight}
              tint={colors.accent}
              title={t('logbook.openFlight')}
            />
          </LogbookGroup>
        ) : null}

        <LogbookSectionHeader title={t('logbook.recordingTitle')} />
        <LogbookGroup>
          <LogbookValueRow icon={logbookIcons.recording} tint={brand.dusk[0]} title={t('logbook.duration')} value={formatDuration(stats.durationS / 60)} />
          <LogbookValueRow icon={logbookIcons.points} tint={brand.lagoon[1]} title={t('logbook.points')} value={nf.format(stats.points)} />
          <LogbookValueRow
            icon={logbookIcons.battery}
            tint={brand.meadow[1]}
            title={t('logbook.batteryUsage')}
            value={batteryDrain === null ? '—' : `${nf.format(batteryDrain)} %/h`}
          />
          <LogbookValueRow
            icon={logbookIcons.dilation}
            tint={brand.sunset[0]}
            title={t('logbook.dilation')}
            value={t('logbook.dilationValue', { sign: stats.timeDilationS >= 0 ? '+' : '−', nanoseconds: nf.format(Math.abs(stats.timeDilationS) * 1e9) })}
          />
        </LogbookGroup>
        <LogbookSectionFooter>{t('logbook.dilationHow')}</LogbookSectionFooter>

        <LogbookSectionHeader title={t('logbook.countriesTitle')} />
        {countries.length ? (
          <LogbookGroup>
            {countries.map((country) => (
              <LogbookTextRow key={country.code} title={country.name} />
            ))}
          </LogbookGroup>
        ) : (
          <LogbookSectionFooter>{t('logbook.countriesNone')}</LogbookSectionFooter>
        )}

        <LogbookSectionHeader title={t('logbook.timezonesTitle')} />
        {timeZones.length ? (
          <LogbookGroup>
            {timeZones.map((zone) => (
              <LogbookTextRow key={zone} title={zone.replaceAll('_', ' ')} />
            ))}
          </LogbookGroup>
        ) : (
          <LogbookSectionFooter>{t('logbook.timezonesNone')}</LogbookSectionFooter>
        )}

        <LogbookSectionHeader title={t('logbook.exportTitle')} />
        <LogbookGroup>
          {exportFormats.map(({ format, label, accessibleFormat }) => (
            <LogbookActionRow
              key={format}
              icon={logbookIcons.export}
              title={label}
              accessibilityLabel={t('logbook.exportFormatA11y', { format: accessibleFormat })}
              onPress={() => void shareTrack(data.points, title, format)}
            />
          ))}
        </LogbookGroup>

        {raw !== null ? (
          <>
            <LogbookSectionHeader title={t('logbook.rawTitle')} />
            <LogbookGroup>
              <LogbookValueRow icon={logbookIcons.rawData} tint={brand.lagoon[1]} title={t('logbook.rawSize')} value={formatMegabytes(raw, i18n.language)} />
              <LogbookActionRow icon={logbookIcons.export} title={t('logbook.exportRaw')} onPress={() => void shareRaw(track.id, title).catch(fail)} />
              {SPEEDUPS.map((n) => (
                <LogbookActionRow key={n} icon={logbookIcons.replay} title={t('logbook.replay', { n })} onPress={() => replay(n)} />
              ))}
            </LogbookGroup>
            <LogbookSectionFooter>{t('logbook.rawHow')}</LogbookSectionFooter>
          </>
        ) : null}

        <View style={styles.deleteGroup}>
          <LogbookGroup>
            <LogbookActionRow icon={logbookIcons.trash} tone="danger" title={t('logbook.delete')} onPress={confirmDelete} />
          </LogbookGroup>
        </View>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  map: { height: 260, borderRadius: radius.md, borderCurve: 'continuous', overflow: 'hidden' },
  simulated: {
    alignSelf: 'flex-start',
    marginTop: spacing.md,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  grid: { marginTop: spacing.lg, marginBottom: spacing.lg },
  deleteGroup: { marginTop: spacing.xl },
});
