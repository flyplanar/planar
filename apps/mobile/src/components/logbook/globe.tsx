import {
  BlurMask,
  Canvas,
  Circle,
  Group,
  Path,
  RadialGradient,
  Skia,
  vec,
  usePathValue,
  type SkPathBuilder,
  type SkSize,
} from '@shopify/react-native-skia';
import {
  createGlobeProjection,
  findNearestGlobeRoute,
  globeHorizonPoint,
  globeRadius,
  globeUnitVector,
  GLOBE_RADIUS_RATIO,
  projectGlobeVector,
  type GlobeHitRoute,
  type GlobeProjection,
  type GlobeProjectionTransform,
  type GlobeUnitVector,
} from '@planar/stats';
import {
  GestureDetector,
  GestureHandlerRootView,
  useExclusiveGestures,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDecay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, StyleSheet, useColorScheme, type StyleProp, type ViewStyle } from 'react-native';
import { EARTH_LAND_RINGS } from './earth-land';

const DEGREES = Math.PI / 180;
const TWO_PI = Math.PI * 2;
const SPIN_DURATION_MS = 140_000;
const ROTATION_LIMIT = 1.48;
const MAX_ROUTE_STEPS_PER_LEG = 48;
const ROUTE_SAMPLE_ANGLE = 4 * DEGREES;

/** A geographic point in decimal degrees. */
export interface GlobeCoordinate {
  latitude: number;
  longitude: number;
}

/** A route drawn on the visible hemisphere. Two endpoints are enough for a great-circle arc. */
export interface GlobeRoute {
  id: string;
  coordinates: readonly GlobeCoordinate[];
  color: string;
}

/** An airport marker; its optional color defaults to the Planar lagoon accent. */
export interface GlobeAirport extends GlobeCoordinate {
  id: string;
  color?: string;
}

export interface GlobeProps {
  routes: readonly GlobeRoute[];
  airports?: readonly GlobeAirport[];
  /** Initial point facing the viewer. Later rotation is managed by the globe. */
  initialCenter?: GlobeCoordinate;
  /** Slowly turn the globe while idle. Disabled automatically for reduced-motion users. */
  autoRotate?: boolean;
  /** Screen-reader description supplied by the caller so it can be localized. */
  accessibilityLabel: string;
  /** Fixed height; the globe is square (full width) when omitted. */
  height?: number;
  /**
   * Called with the id of the route under the finger when a still globe is tapped. A touch on a
   * globe that is still turning only stops it. Off while a screen reader runs.
   */
  onRoutePress?: (routeId: string) => void;
  style?: StyleProp<ViewStyle>;
}

type Projection = GlobeProjection;
type ProjectionTransform = GlobeProjectionTransform;
type UnitVector = GlobeUnitVector;

interface RoutePathGroup {
  color: string;
  /** Changes whenever the set of routes changes, so the animated path is rebuilt. */
  signature: string;
  routes: readonly (readonly UnitVector[])[];
}

/** Interpolates two geographic endpoints over the shorter great-circle arc. */
function greatCirclePoint(a: GlobeCoordinate, b: GlobeCoordinate, t: number): GlobeCoordinate {
  'worklet';
  const aLat = a.latitude * DEGREES;
  const aLon = a.longitude * DEGREES;
  const bLat = b.latitude * DEGREES;
  const bLon = b.longitude * DEGREES;
  const ax = Math.cos(aLat) * Math.cos(aLon);
  const ay = Math.cos(aLat) * Math.sin(aLon);
  const az = Math.sin(aLat);
  const bx = Math.cos(bLat) * Math.cos(bLon);
  const by = Math.cos(bLat) * Math.sin(bLon);
  const bz = Math.sin(bLat);
  const dot = Math.max(-1, Math.min(1, ax * bx + ay * by + az * bz));
  const angle = Math.acos(dot);
  if (angle < 1e-5) {
    return { latitude: a.latitude + (b.latitude - a.latitude) * t, longitude: a.longitude + (b.longitude - a.longitude) * t };
  }
  const sinAngle = Math.sin(angle);
  const left = Math.sin((1 - t) * angle) / sinAngle;
  const right = Math.sin(t * angle) / sinAngle;
  const x = left * ax + right * bx;
  const y = left * ay + right * by;
  const z = left * az + right * bz;
  return {
    latitude: Math.atan2(z, Math.sqrt(x * x + y * y)) / DEGREES,
    longitude: Math.atan2(y, x) / DEGREES,
  };
}

/** Converts route coordinates to unit vectors once, before the animated path rebuilds. */
export function toUnitVector(coordinate: GlobeCoordinate): UnitVector {
  return globeUnitVector(coordinate.latitude, coordinate.longitude);
}

/** Samples every geodesic leg with a mobile-friendly, bounded number of points. */
export function sampleRoute(coordinates: readonly GlobeCoordinate[]): readonly UnitVector[] {
  if (coordinates.length < 2) return [];
  const samples: UnitVector[] = [];
  for (let leg = 0; leg < coordinates.length - 1; leg += 1) {
    const a = coordinates[leg]!;
    const b = coordinates[leg + 1]!;
    const latA = a.latitude * DEGREES;
    const latB = b.latitude * DEGREES;
    const lonA = a.longitude * DEGREES;
    const lonB = b.longitude * DEGREES;
    const dot = Math.max(
      -1,
      Math.min(1, Math.sin(latA) * Math.sin(latB) + Math.cos(latA) * Math.cos(latB) * Math.cos(lonA - lonB)),
    );
    const angle = Math.acos(dot);
    const steps = Math.max(1, Math.min(MAX_ROUTE_STEPS_PER_LEG, Math.ceil(angle / ROUTE_SAMPLE_ANGLE)));
    for (let step = leg === 0 ? 0 : 1; step <= steps; step += 1) {
      samples.push(toUnitVector(greatCirclePoint(a, b, step / steps)));
    }
  }
  return samples;
}

function wrapAngle(angle: number): number {
  'worklet';
  return angle - TWO_PI * Math.floor((angle + Math.PI) / TWO_PI);
}

/** Follows the horizon circle from one angle by a signed sweep, in small steps. */
function appendHorizonArc(builder: SkPathBuilder, transform: ProjectionTransform, from: number, sweep: number): void {
  'worklet';
  const steps = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 36)));
  for (let step = 1; step <= steps; step += 1) {
    const angle = from + (sweep * step) / steps;
    builder.lineTo(transform.cx + transform.radius * Math.cos(angle), transform.cy + transform.radius * Math.sin(angle));
  }
}

/**
 * Land ring clipped to the visible hemisphere. For fills, each hidden stretch is replaced by the
 * shorter horizon arc between where the coast leaves and re-enters the visible side, so land that
 * crosses the horizon is closed by the edge of the globe instead of a straight chord.
 */
export function appendLandRing(
  builder: SkPathBuilder,
  mode: 'fill' | 'stroke',
  ring: readonly UnitVector[],
  transform: ProjectionTransform,
): void {
  'worklet';
  const count = ring.length;
  if (count < 3 || transform.radius <= 0) return;
  const points: Projection[] = [];
  let firstEntry = -1;
  let anyVisible = false;
  for (let index = 0; index < count; index += 1) points.push(projectGlobeVector(ring[index]!, transform));
  for (let index = 0; index < count; index += 1) {
    const current = points[index]!;
    const previous = points[(index - 1 + count) % count]!;
    if (current.depth >= 0) anyVisible = true;
    if (firstEntry < 0 && current.depth >= 0 && previous.depth < 0) firstEntry = index;
  }
  if (!anyVisible) return;

  if (firstEntry < 0) {
    // Entirely visible.
    builder.moveTo(points[0]!.x, points[0]!.y);
    for (let index = 1; index < count; index += 1) builder.lineTo(points[index]!.x, points[index]!.y);
    if (mode === 'fill') builder.close();
    return;
  }

  let started = false;
  let exitAngle = 0;
  for (let step = 0; step <= count; step += 1) {
    const index = (firstEntry + step) % count;
    const current = points[index]!;
    const previous = points[(index - 1 + count) % count]!;
    if (current.depth >= 0) {
      if (previous.depth < 0) {
        const edge = globeHorizonPoint(previous, current, transform);
        if (!started) {
          builder.moveTo(edge.x, edge.y);
          started = true;
        } else if (mode === 'fill') {
          const entryAngle = Math.atan2(edge.y - transform.cy, edge.x - transform.cx);
          appendHorizonArc(builder, transform, exitAngle, wrapAngle(entryAngle - exitAngle));
        } else {
          builder.moveTo(edge.x, edge.y);
        }
      }
      if (step < count) builder.lineTo(current.x, current.y);
    } else if (previous.depth >= 0) {
      const edge = globeHorizonPoint(previous, current, transform);
      builder.lineTo(edge.x, edge.y);
      exitAngle = Math.atan2(edge.y - transform.cy, edge.x - transform.cx);
    }
  }
  if (mode === 'fill') builder.close();
}

export function appendRoute(
  builder: SkPathBuilder,
  samples: readonly UnitVector[],
  transform: ProjectionTransform,
): void {
  'worklet';
  if (samples.length < 2 || transform.radius <= 0) return;
  let open = false;
  let previous: Projection | null = null;
  for (let index = 0; index < samples.length; index += 1) {
    const sample = samples[index]!;
    const current = projectGlobeVector(sample, transform);
    if (current.depth >= 0) {
      if (!open) {
        if (previous && previous.depth < 0) {
          const edge = globeHorizonPoint(previous, current, transform);
          builder.moveTo(edge.x, edge.y);
        } else {
          builder.moveTo(current.x, current.y);
        }
        open = true;
      }
      builder.lineTo(current.x, current.y);
    } else if (open && previous) {
      const edge = globeHorizonPoint(previous, current, transform);
      builder.lineTo(edge.x, edge.y);
      open = false;
    }
    previous = current;
  }
}

function startIdleRotation(rotationLon: { value: number }): void {
  'worklet';
  // Reanimated repeats negative counts forever; the 2π reset is projection-periodic.
  rotationLon.value = withRepeat(
    withTiming(rotationLon.value + TWO_PI, {
      duration: SPIN_DURATION_MS,
      easing: Easing.linear,
      reduceMotion: ReduceMotion.System,
    }),
    -1,
    false,
    undefined,
    ReduceMotion.System,
  );
}

function RouteArcs({ group, canvasSize, rotationLon, rotationLat }: {
  group: RoutePathGroup;
  canvasSize: { value: SkSize };
  rotationLon: { value: number };
  rotationLat: { value: number };
}) {
  const path = usePathValue((builder) => {
    'worklet';
    const { width, height } = canvasSize.value;
    const radius = globeRadius(width, height);
    const transform = createGlobeProjection(rotationLon.value, rotationLat.value, width / 2, height / 2, radius);
    for (const route of group.routes) {
      appendRoute(builder, route, transform);
    }
  }, Skia.Path.Make());

  return (
    <Group>
      <Path path={path} style="stroke" strokeWidth={5} strokeCap="round" strokeJoin="round" color={group.color} opacity={0.2} />
      <Path path={path} style="stroke" strokeWidth={1.8} strokeCap="round" strokeJoin="round" color={group.color} />
    </Group>
  );
}

function AirportDot({ airport, canvasSize, rotationLon, rotationLat }: {
  airport: GlobeAirport;
  canvasSize: { value: SkSize };
  rotationLon: { value: number };
  rotationLat: { value: number };
}) {
  const vector = globeUnitVector(airport.latitude, airport.longitude);
  const point = useDerivedValue(() => {
    const { width, height } = canvasSize.value;
    return projectGlobeVector(vector, createGlobeProjection(rotationLon.value, rotationLat.value, width / 2, height / 2, globeRadius(width, height)));
  });
  const position = useDerivedValue(() => ({ x: point.value.x, y: point.value.y }));
  const dotRadius = useDerivedValue(() => (point.value.depth >= 0 ? 3.2 : 0));

  return <Circle c={position} r={dotRadius} color={airport.color ?? '#FF9A3C'} />;
}

/** Follows VoiceOver / TalkBack being turned on or off. */
function useScreenReaderEnabled(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((value) => {
      if (active) setEnabled(value);
    });
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', setEnabled);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return enabled;
}

/**
 * Offline orthographic globe for the annual logbook. Feed it the real route points and their
 * stable Planar route colors; the screen can wrap it in any editorial card it needs.
 */
export function Globe({
  routes,
  airports = [],
  initialCenter = { latitude: 22, longitude: 8 },
  autoRotate = true,
  accessibilityLabel,
  height,
  onRoutePress,
  style,
}: GlobeProps) {
  const reducedMotion = useReducedMotion();
  const rotationLon = useSharedValue(initialCenter.longitude * DEGREES);
  const rotationLat = useSharedValue(Math.max(-ROTATION_LIMIT, Math.min(ROTATION_LIMIT, initialCenter.latitude * DEGREES)));
  const canvasSize = useSharedValue<SkSize>({ width: 0, height: 0 });
  const autoRotateEnabled = useSharedValue(autoRotate && !reducedMotion);
  // Whether a fling or a turn to the centre is under way, per axis. The idle spin does not count:
  // it is too slow to move a route away from the finger.
  const lonMoving = useSharedValue(false);
  const latMoving = useSharedValue(false);
  // State at touch-down, read by the tap: the touch stops the globe, so this is where it stays.
  const touchWasMoving = useSharedValue(false);
  const touchLon = useSharedValue(0);
  const touchLat = useSharedValue(0);
  const panActive = useSharedValue(false);
  const screenReader = useScreenReaderEnabled();
  const landVectors = useMemo(
    () => EARTH_LAND_RINGS.map((ring) => ring.map((coordinate) => toUnitVector({ longitude: coordinate[0], latitude: coordinate[1] }))),
    [],
  );
  const centerX = useDerivedValue(() => canvasSize.value.width / 2);
  const centerY = useDerivedValue(() => canvasSize.value.height / 2);
  const radius = useDerivedValue(() => globeRadius(canvasSize.value.width, canvasSize.value.height));
  const gradientCenter = useDerivedValue(() => vec(centerX.value - radius.value * 0.34, centerY.value - radius.value * 0.38));
  const gradientRadius = useDerivedValue(() => radius.value * 1.55);
  // Each route is sampled once, both for drawing (grouped by colour) and for hit-testing taps.
  const { routeGroups, hitRoutes } = useMemo(() => {
    const groups = new Map<string, { color: string; ids: string[]; routes: UnitVector[][] }>();
    const hits: GlobeHitRoute[] = [];
    for (const route of routes) {
      const points = sampleRoute(route.coordinates);
      if (points.length < 2) continue;
      let group = groups.get(route.color);
      if (!group) {
        group = { color: route.color, ids: [], routes: [] };
        groups.set(route.color, group);
      }
      group.ids.push(route.id);
      group.routes.push([...points]);
      hits.push({ id: route.id, points });
    }
    return {
      routeGroups: [...groups.values()].map(({ color, ids, routes: sampled }): RoutePathGroup => ({ color, signature: ids.join('|'), routes: sampled })),
      hitRoutes: hits,
    };
  }, [routes]);

  // Horizontal drags turn the globe; vertical ones are left to the scroll view around it.
  const pan = usePanGesture({
    activeOffsetX: [-8, 8],
    failOffsetY: [-12, 12],
    // Touch-down stops any motion, like a scroll view, and remembers whether there was any.
    onBegin: () => {
      touchWasMoving.value = lonMoving.value || latMoving.value;
      cancelAnimation(rotationLon);
      cancelAnimation(rotationLat);
      lonMoving.value = false;
      latMoving.value = false;
      touchLon.value = rotationLon.value;
      touchLat.value = rotationLat.value;
    },
    onActivate: () => {
      panActive.value = true;
      cancelAnimation(rotationLon);
      cancelAnimation(rotationLat);
      // A turn to the centre started during the touch is cancelled here, without its completion.
      lonMoving.value = false;
      latMoving.value = false;
    },
    onUpdate: (event) => {
      const dragRadius = Math.max(1, Math.min(canvasSize.value.width, canvasSize.value.height) * GLOBE_RADIUS_RATIO);
      rotationLon.value -= event.changeX / dragRadius;
      rotationLat.value = Math.max(-ROTATION_LIMIT, Math.min(ROTATION_LIMIT, rotationLat.value + event.changeY / dragRadius));
    },
    onDeactivate: (event) => {
      const dragRadius = Math.max(1, Math.min(canvasSize.value.width, canvasSize.value.height) * GLOBE_RADIUS_RATIO);
      if (!event.canceled) {
        lonMoving.value = true;
        latMoving.value = true;
        rotationLon.value = withDecay(
          { velocity: -event.velocityX / dragRadius, deceleration: 0.994 },
          (finished) => {
            if (!finished) return;
            lonMoving.value = false;
            if (autoRotateEnabled.value) startIdleRotation(rotationLon);
          },
        );
        rotationLat.value = withDecay(
          { velocity: event.velocityY / dragRadius, deceleration: 0.994, clamp: [-ROTATION_LIMIT, ROTATION_LIMIT] },
          (finished) => {
            if (finished) latMoving.value = false;
          },
        );
      } else if (autoRotateEnabled.value) {
        startIdleRotation(rotationLon);
      }
    },
    // A touch that never turned into a drag (a tap, or a vertical scroll) resumes the idle spin it stopped.
    onFinalize: () => {
      if (!panActive.value && autoRotateEnabled.value) startIdleRotation(rotationLon);
      panActive.value = false;
    },
  });

  const openRouteAt = (x: number, y: number, width: number, height: number, centerLon: number, centerLat: number) => {
    const id = findNearestGlobeRoute(x, y, { width, height, centerLonRad: centerLon, centerLatRad: centerLat }, hitRoutes);
    if (id) onRoutePress?.(id);
  };

  // Runs only once the pan has failed, so a drag never opens a route. VoiceOver users get the
  // list of flights instead: its synthetic touches must not open whichever route is in the middle.
  const tap = useTapGesture({
    enabled: onRoutePress !== undefined && hitRoutes.length > 0 && !screenReader,
    maxDistance: 10,
    onActivate: (event) => {
      // Also skipped when a turn to the centre started during the touch: the routes have moved.
      if (touchWasMoving.value || lonMoving.value || latMoving.value) return;
      scheduleOnRN(openRouteAt, event.x, event.y, canvasSize.value.width, canvasSize.value.height, touchLon.value, touchLat.value);
    },
  });

  const gesture = useExclusiveGestures(pan, tap);

  const fillPath = usePathValue((fill) => {
    'worklet';
    const { width, height } = canvasSize.value;
    const sphereRadius = globeRadius(width, height);
    const transform = createGlobeProjection(rotationLon.value, rotationLat.value, width / 2, height / 2, sphereRadius);
    for (const ring of landVectors) {
      appendLandRing(fill, 'fill', ring, transform);
    }
  }, Skia.Path.Make());

  const outlinePath = usePathValue((stroke) => {
    'worklet';
    const { width, height } = canvasSize.value;
    const sphereRadius = globeRadius(width, height);
    const transform = createGlobeProjection(rotationLon.value, rotationLat.value, width / 2, height / 2, sphereRadius);
    for (const ring of landVectors) {
      appendLandRing(stroke, 'stroke', ring, transform);
    }
  }, Skia.Path.Make());

  // Decided on the JS thread: reading the shared value back right after writing it can still return the old value.
  const spinWhileIdle = autoRotate && !reducedMotion;
  useEffect(() => {
    autoRotateEnabled.set(spinWhileIdle);
    cancelAnimation(rotationLon);
    lonMoving.set(false);
    if (spinWhileIdle) startIdleRotation(rotationLon);
    return () => cancelAnimation(rotationLon);
  }, [spinWhileIdle, autoRotateEnabled, lonMoving, rotationLon]);

  // Turn to the requested centre when it changes (e.g. once the flights have loaded), by the short way round.
  const centerLat = initialCenter.latitude;
  const centerLon = initialCenter.longitude;
  useEffect(() => {
    if (spinWhileIdle) return;
    const targetLat = Math.max(-ROTATION_LIMIT, Math.min(ROTATION_LIMIT, centerLat * DEGREES));
    const current = rotationLon.get();
    const delta = ((((centerLon * DEGREES - current) % TWO_PI) + 3 * Math.PI) % TWO_PI) - Math.PI;
    const timing = { duration: reducedMotion ? 0 : 900, easing: Easing.out(Easing.cubic) };
    lonMoving.set(true);
    latMoving.set(true);
    rotationLon.set(
      withTiming(current + delta, timing, (finished) => {
        if (finished) lonMoving.set(false);
      }),
    );
    rotationLat.set(
      withTiming(targetLat, timing, (finished) => {
        if (finished) latMoving.set(false);
      }),
    );
  }, [centerLat, centerLon, spinWhileIdle, latMoving, lonMoving, reducedMotion, rotationLat, rotationLon]);

  const dark = useColorScheme() !== 'light';
  const oceanColors = dark ? ['#48BFE2', '#12618D', '#0A2340'] : ['#A6E5F0', '#3EA4C4', '#1D5882'];
  const landColor = dark ? '#64C7A1' : '#338D76';
  const atmosphereColor = dark ? '#46D9F4' : '#26A8D8';

  return (
    <GestureHandlerRootView style={[styles.root, height === undefined ? styles.square : { height }, style]} accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel}>
      <GestureDetector gesture={gesture}>
        <Canvas style={styles.canvas} onSize={canvasSize}>
          <Circle cx={centerX} cy={centerY} r={radius} color={atmosphereColor} opacity={0.22}>
            <BlurMask blur={10} style="normal" />
          </Circle>
          <Circle cx={centerX} cy={centerY} r={radius} color={dark ? '#0A2A49' : '#E5F3F4'} />
          <Circle cx={centerX} cy={centerY} r={radius}>
            <RadialGradient c={gradientCenter} r={gradientRadius} colors={oceanColors} positions={[0, 0.58, 1]} />
          </Circle>
          <Path path={fillPath} color={landColor} opacity={dark ? 0.95 : 0.88} />
          <Path path={outlinePath} style="stroke" strokeWidth={0.7} color={dark ? '#B2F1D2' : '#195F5B'} opacity={0.65} />
          {routeGroups.map((group) => (
            <RouteArcs key={`${group.color}:${group.signature}`} group={group} canvasSize={canvasSize} rotationLon={rotationLon} rotationLat={rotationLat} />
          ))}
          {airports.map((airport) => (
            <AirportDot key={airport.id} airport={airport} canvasSize={canvasSize} rotationLon={rotationLon} rotationLat={rotationLat} />
          ))}
          <Circle cx={centerX} cy={centerY} r={radius} style="stroke" strokeWidth={1} color={atmosphereColor} opacity={0.8} />
        </Canvas>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    width: '100%',
    overflow: 'hidden',
  },
  square: { aspectRatio: 1 },
  canvas: {
    ...StyleSheet.absoluteFill,
  },
});
