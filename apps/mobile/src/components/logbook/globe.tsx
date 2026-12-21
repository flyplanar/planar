import { Canvas, Circle, Path, Skia } from '@shopify/react-native-skia';
import { projectOrthographic, sampleGreatCircle, type GlobeCoordinate, type GlobeRotation } from '@planar/stats';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { cancelAnimation, runOnJS, useAnimatedReaction, useSharedValue, withDecay } from 'react-native-reanimated';
import { AppText } from '@/components/ui';
import { NATURAL_EARTH_LAND } from '@/logbook/natural-earth-land';
import type { LogbookMap, MapTrack } from '@/logbook/map-data';
import { brand, routeColor } from '@/theme/brand';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const START_ROTATION: GlobeRotation = { latitude: 20, longitude: -18 };

/** Offline orthographic globe for the annual logbook recap. */
export function LogbookGlobe({ data, year }: { data: LogbookMap | null; year: number }) {
  const { t } = useTranslation();
  const { colors, scheme } = useTheme();
  const { width } = useWindowDimensions();
  const diameter = Math.min(320, Math.max(220, width - spacing.lg * 4));
  const [rotation, setRotation] = useState(START_ROTATION);
  const longitude = useSharedValue(START_ROTATION.longitude);
  const latitude = useSharedValue(START_ROTATION.latitude);
  const dragging = useSharedValue(false);
  const tracks = useMemo(() => data?.tracks.filter((track) => track.year === year) ?? [], [data, year]);
  const airportCodes = useMemo(() => new Set(tracks.flatMap((track) => [track.from, track.to].filter((code): code is string => !!code))), [tracks]);
  const airports = useMemo(() => data?.airports.filter((airport) => airportCodes.has(airport.code)) ?? [], [airportCodes, data]);

  const updateRotation = useCallback((nextLongitude: number, nextLatitude: number) => {
    setRotation({ longitude: nextLongitude, latitude: nextLatitude });
  }, []);
  useAnimatedReaction(
    () => [longitude.value, latitude.value] as const,
    ([nextLongitude, nextLatitude]) => runOnJS(updateRotation)(nextLongitude, nextLatitude),
    [updateRotation],
  );

  // Reanimated gesture worklets update shared values directly on the UI thread.
  /* eslint-disable react-hooks/immutability */
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .onBegin(() => {
          dragging.value = true;
          cancelAnimation(longitude);
          cancelAnimation(latitude);
        })
        .onChange((event) => {
          longitude.value -= (event.changeX / diameter) * 180;
          latitude.value = Math.max(-82, Math.min(82, latitude.value + (event.changeY / diameter) * 180));
        })
        .onEnd((event) => {
          longitude.value = withDecay({ velocity: (-event.velocityX / diameter) * 180, deceleration: 0.994 });
          latitude.value = withDecay({ velocity: (event.velocityY / diameter) * 180, deceleration: 0.994, clamp: [-82, 82] });
        })
        .onFinalize(() => {
          dragging.value = false;
        }),
    [diameter, dragging, latitude, longitude],
  );
  /* eslint-enable react-hooks/immutability */

  useEffect(() => {
    const timer = setInterval(() => {
      if (!dragging.value) longitude.value += 0.08;
    }, 60);
    return () => clearInterval(timer);
  }, [dragging, longitude]);

  const centre = diameter / 2;
  const radius = diameter * 0.41;
  const landPath = useMemo(() => makeLandPath(centre, radius, rotation), [centre, radius, rotation]);
  const routePaths = useMemo(
    () => tracks.map((track) => ({ id: track.id, color: track.from && track.to ? routeColor(track.from, track.to) : brand.lagoon[1], path: makeRoutePath(track, centre, radius, rotation) })),
    [centre, radius, rotation, tracks],
  );
  const airportPoints = useMemo(
    () =>
      airports.flatMap((airport) => {
        const point = projectToCanvas(airport, centre, radius, rotation);
        return point && point.depth >= 0 ? [{ code: airport.code, x: point.x, y: point.y }] : [];
      }),
    [airports, centre, radius, rotation],
  );

  return (
    <View style={styles.section}>
      <AppText variant="title" accessibilityRole="header">
        {t('logbook.globeTitle', { year })}
      </AppText>
      <GestureDetector gesture={pan}>
        <View accessible accessibilityLabel={t('logbook.globeA11y', { count: tracks.length, year })} style={styles.canvasWrap}>
          <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {/* Canvas is deliberately transparent so the circular atmosphere halo can sit behind it. */}
          </View>
          <CanvasContents
            diameter={diameter}
            centre={centre}
            radius={radius}
            landPath={landPath}
            routePaths={routePaths}
            airportPoints={airportPoints}
            isDark={scheme === 'dark'}
            outline={colors.border}
          />
        </View>
      </GestureDetector>
      <AppText variant="caption" muted style={styles.hint}>
        {tracks.length ? t('logbook.globeHint') : t('logbook.globeEmpty')}
      </AppText>
    </View>
  );
}

function CanvasContents({
  diameter,
  centre,
  radius,
  landPath,
  routePaths,
  airportPoints,
  isDark,
  outline,
}: {
  diameter: number;
  centre: number;
  radius: number;
  landPath: ReturnType<typeof Skia.Path.Make>;
  routePaths: { id: string; color: string; path: ReturnType<typeof Skia.Path.Make> }[];
  airportPoints: { code: string; x: number; y: number }[];
  isDark: boolean;
  outline: string;
}) {
  return (
    <Canvas style={{ width: diameter, height: diameter }}>
      <Circle cx={centre} cy={centre} r={radius + 8} color={isDark ? 'rgba(24,200,232,0.12)' : 'rgba(58,123,255,0.11)'} />
      <Circle cx={centre} cy={centre} r={radius} color={isDark ? '#102B52' : '#C9E9F5'} />
      <Circle cx={centre} cy={centre} r={radius} color={isDark ? '#133961' : '#D9F0F6'} />
      <Path path={landPath} color={isDark ? '#2E8C78' : '#62B486'} />
      {routePaths.map((route) => (
        <Path key={route.id} path={route.path} color={route.color} style="stroke" stroke={{ width: 1.65 }} />
      ))}
      {airportPoints.map((airport) => (
        <Circle key={`${airport.code}-${airport.x.toFixed(2)}-${airport.y.toFixed(2)}`} cx={airport.x} cy={airport.y} r={2.25} color="#FFFFFF" />
      ))}
      <Circle cx={centre} cy={centre} r={radius} color={outline} style="stroke" strokeWidth={1} />
    </Canvas>
  );
}

function makeLandPath(centre: number, radius: number, rotation: GlobeRotation) {
  const path = Skia.PathBuilder.Make();
  for (const ring of NATURAL_EARTH_LAND) {
    let open = false;
    for (let index = 0; index < ring.length; index += 2) {
      const point = projectToCanvas({ lat: ring[index + 1]! / 100, lon: ring[index]! / 100 }, centre, radius, rotation);
      if (!point || point.depth < 0) {
        if (open) path.close();
        open = false;
        continue;
      }
      if (open) path.lineTo(point.x, point.y);
      else {
        path.moveTo(point.x, point.y);
        open = true;
      }
    }
    if (open) path.close();
  }
  return path.build();
}

function makeRoutePath(track: MapTrack, centre: number, radius: number, rotation: GlobeRotation) {
  const path = Skia.PathBuilder.Make();
  const start = track.path[0];
  const end = track.path[track.path.length - 1];
  if (!start || !end) return path.build();
  let open = false;
  for (const coordinate of sampleGreatCircle({ lat: start.lat, lon: start.lon }, { lat: end.lat, lon: end.lon }, 72)) {
    const point = projectToCanvas(coordinate, centre, radius, rotation);
    if (point.depth < 0) {
      open = false;
      continue;
    }
    if (open) path.lineTo(point.x, point.y);
    else {
      path.moveTo(point.x, point.y);
      open = true;
    }
  }
  return path.build();
}

function projectToCanvas(coordinate: GlobeCoordinate, centre: number, radius: number, rotation: GlobeRotation) {
  const projected = projectOrthographic(coordinate, rotation);
  return { x: centre + projected.x * radius, y: centre - projected.y * radius, depth: projected.depth };
}

const styles = StyleSheet.create({
  section: { alignItems: 'center', gap: spacing.sm },
  canvasWrap: { alignItems: 'center', justifyContent: 'center' },
  hint: { textAlign: 'center', paddingHorizontal: spacing.lg },
});
