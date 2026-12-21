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
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
} from 'react-native-gesture-handler';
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
import { useEffect, useMemo } from 'react';
import { StyleSheet, useColorScheme, type StyleProp, type ViewStyle } from 'react-native';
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
  style?: StyleProp<ViewStyle>;
}

interface Projection {
  x: number;
  y: number;
  depth: number;
}

interface ProjectionTransform {
  cx: number;
  cy: number;
  radius: number;
  sinCenterLon: number;
  cosCenterLon: number;
  sinCenterLat: number;
  cosCenterLat: number;
}

interface UnitVector {
  x: number;
  y: number;
  z: number;
}

interface RoutePathGroup {
  color: string;
  /** Changes whenever the set of routes changes, so the animated path is rebuilt. */
  signature: string;
  routes: readonly (readonly UnitVector[])[];
}

/** Orthographic projection after rotating the globe's center to (centerLon, centerLat). */
function project(
  longitude: number,
  latitude: number,
  centerLon: number,
  centerLat: number,
  cx: number,
  cy: number,
  radius: number,
): Projection {
  'worklet';
  const lat = latitude * DEGREES;
  const dLon = (longitude * DEGREES) - centerLon;
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const sinCenterLat = Math.sin(centerLat);
  const cosCenterLat = Math.cos(centerLat);
  const east = cosLat * Math.sin(dLon);
  const north = cosCenterLat * sinLat - sinCenterLat * cosLat * Math.cos(dLon);
  const depth = sinCenterLat * sinLat + cosCenterLat * cosLat * Math.cos(dLon);
  return { x: cx + radius * east, y: cy - radius * north, depth };
}

function createProjectionTransform(
  centerLon: number,
  centerLat: number,
  cx: number,
  cy: number,
  radius: number,
): ProjectionTransform {
  'worklet';
  return {
    cx,
    cy,
    radius,
    sinCenterLon: Math.sin(centerLon),
    cosCenterLon: Math.cos(centerLon),
    sinCenterLat: Math.sin(centerLat),
    cosCenterLat: Math.cos(centerLat),
  };
}

function projectUnitVector(vector: UnitVector, transform: ProjectionTransform): Projection {
  'worklet';
  const centerPlane = vector.x * transform.cosCenterLon + vector.y * transform.sinCenterLon;
  return {
    x: transform.cx + transform.radius * (vector.y * transform.cosCenterLon - vector.x * transform.sinCenterLon),
    y: transform.cy - transform.radius * (transform.cosCenterLat * vector.z - transform.sinCenterLat * centerPlane),
    depth: transform.sinCenterLat * vector.z + transform.cosCenterLat * centerPlane,
  };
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
function toUnitVector(coordinate: GlobeCoordinate): UnitVector {
  const latitude = coordinate.latitude * DEGREES;
  const longitude = coordinate.longitude * DEGREES;
  const cosLatitude = Math.cos(latitude);
  return {
    x: cosLatitude * Math.cos(longitude),
    y: cosLatitude * Math.sin(longitude),
    z: Math.sin(latitude),
  };
}

/** Samples every geodesic leg with a mobile-friendly, bounded number of points. */
function sampleRoute(coordinates: readonly GlobeCoordinate[]): readonly UnitVector[] {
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

/** Returns the point where a projected segment crosses the sphere's circular horizon. */
function horizonPoint(a: Projection, b: Projection, cx: number, cy: number, radius: number): { x: number; y: number } {
  'worklet';
  const denominator = a.depth - b.depth;
  const t = denominator === 0 ? 0.5 : a.depth / denominator;
  const rawX = a.x + (b.x - a.x) * t;
  const rawY = a.y + (b.y - a.y) * t;
  const dx = rawX - cx;
  const dy = rawY - cy;
  const length = Math.sqrt(dx * dx + dy * dy) || 1;
  return { x: cx + (dx * radius) / length, y: cy + (dy * radius) / length };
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
 * horizon arc it winds along (measured from the hidden points' screen directions), so a landmass
 * that crosses the horizon is closed by the edge of the globe instead of a straight chord.
 */
function appendLandRing(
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
  for (let index = 0; index < count; index += 1) points.push(projectUnitVector(ring[index]!, transform));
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

  const angleOf = (point: { x: number; y: number }) => Math.atan2(point.y - transform.cy, point.x - transform.cx);
  let started = false;
  let hiddenAngle = 0;
  let hiddenSweep = 0;
  for (let step = 0; step <= count; step += 1) {
    const index = (firstEntry + step) % count;
    const current = points[index]!;
    const previous = points[(index - 1 + count) % count]!;
    if (current.depth >= 0) {
      if (previous.depth < 0) {
        const edge = horizonPoint(previous, current, transform.cx, transform.cy, transform.radius);
        if (!started) {
          builder.moveTo(edge.x, edge.y);
          started = true;
        } else if (mode === 'fill') {
          hiddenSweep += wrapAngle(angleOf(edge) - hiddenAngle);
          appendHorizonArc(builder, transform, angleOf(edge) - hiddenSweep, hiddenSweep);
        } else {
          builder.moveTo(edge.x, edge.y);
        }
      }
      if (step < count) builder.lineTo(current.x, current.y);
    } else if (previous.depth >= 0) {
      const edge = horizonPoint(previous, current, transform.cx, transform.cy, transform.radius);
      builder.lineTo(edge.x, edge.y);
      hiddenAngle = angleOf(edge);
      hiddenSweep = 0;
      const angle = angleOf(current);
      hiddenSweep += wrapAngle(angle - hiddenAngle);
      hiddenAngle = angle;
    } else {
      const angle = angleOf(current);
      hiddenSweep += wrapAngle(angle - hiddenAngle);
      hiddenAngle = angle;
    }
  }
  if (mode === 'fill') builder.close();
}

function appendRoute(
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
    const current = projectUnitVector(sample, transform);
    if (current.depth >= 0) {
      if (!open) {
        if (previous && previous.depth < 0) {
          const edge = horizonPoint(previous, current, transform.cx, transform.cy, transform.radius);
          builder.moveTo(edge.x, edge.y);
        } else {
          builder.moveTo(current.x, current.y);
        }
        open = true;
      }
      builder.lineTo(current.x, current.y);
    } else if (open && previous) {
      const edge = horizonPoint(previous, current, transform.cx, transform.cy, transform.radius);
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
    const radius = Math.max(0, Math.min(width, height) * 0.405);
    const transform = createProjectionTransform(rotationLon.value, rotationLat.value, width / 2, height / 2, radius);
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
  const position = useDerivedValue(() => {
    const { width, height } = canvasSize.value;
    const radius = Math.max(0, Math.min(width, height) * 0.405);
    const point = project(airport.longitude, airport.latitude, rotationLon.value, rotationLat.value, width / 2, height / 2, radius);
    return { x: point.x, y: point.y };
  });
  const dotRadius = useDerivedValue(() => {
    const { width, height } = canvasSize.value;
    const radius = Math.max(0, Math.min(width, height) * 0.405);
    const point = project(airport.longitude, airport.latitude, rotationLon.value, rotationLat.value, width / 2, height / 2, radius);
    return point.depth >= 0 ? 3.2 : 0;
  });

  return <Circle c={position} r={dotRadius} color={airport.color ?? '#FF9A3C'} />;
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
  style,
}: GlobeProps) {
  const reducedMotion = useReducedMotion();
  const rotationLon = useSharedValue(initialCenter.longitude * DEGREES);
  const rotationLat = useSharedValue(Math.max(-ROTATION_LIMIT, Math.min(ROTATION_LIMIT, initialCenter.latitude * DEGREES)));
  const canvasSize = useSharedValue<SkSize>({ width: 0, height: 0 });
  const autoRotateEnabled = useSharedValue(autoRotate && !reducedMotion);
  const landVectors = useMemo(
    () => EARTH_LAND_RINGS.map((ring) => ring.map((coordinate) => toUnitVector({ longitude: coordinate[0], latitude: coordinate[1] }))),
    [],
  );
  const centerX = useDerivedValue(() => canvasSize.value.width / 2);
  const centerY = useDerivedValue(() => canvasSize.value.height / 2);
  const radius = useDerivedValue(() => Math.max(0, Math.min(canvasSize.value.width, canvasSize.value.height) * 0.405));
  const gradientCenter = useDerivedValue(() => vec(centerX.value - radius.value * 0.34, centerY.value - radius.value * 0.38));
  const gradientRadius = useDerivedValue(() => radius.value * 1.55);
  const routeGroups = useMemo(() => {
    const groups = new Map<string, { color: string; ids: string[]; routes: UnitVector[][] }>();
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
    }
    return [...groups.values()].map(({ color, ids, routes: sampled }): RoutePathGroup => ({ color, signature: ids.join('|'), routes: sampled }));
  }, [routes]);

  // Horizontal drags turn the globe; vertical ones are left to the scroll view around it.
  const pan = usePanGesture({
    activeOffsetX: [-8, 8],
    failOffsetY: [-12, 12],
    onActivate: () => {
      cancelAnimation(rotationLon);
      cancelAnimation(rotationLat);
    },
    onUpdate: (event) => {
      const dragRadius = Math.max(1, Math.min(canvasSize.value.width, canvasSize.value.height) * 0.405);
      rotationLon.value -= event.changeX / dragRadius;
      rotationLat.value = Math.max(-ROTATION_LIMIT, Math.min(ROTATION_LIMIT, rotationLat.value + event.changeY / dragRadius));
    },
    onDeactivate: (event) => {
      const dragRadius = Math.max(1, Math.min(canvasSize.value.width, canvasSize.value.height) * 0.405);
      if (!event.canceled) {
        rotationLon.value = withDecay(
          { velocity: -event.velocityX / dragRadius, deceleration: 0.994 },
          (finished) => {
            if (finished && autoRotateEnabled.value) startIdleRotation(rotationLon);
          },
        );
        rotationLat.value = withDecay({ velocity: event.velocityY / dragRadius, deceleration: 0.994, clamp: [-ROTATION_LIMIT, ROTATION_LIMIT] });
      } else if (autoRotateEnabled.value) {
        startIdleRotation(rotationLon);
      }
    },
  });

  const fillPath = usePathValue((fill) => {
    'worklet';
    const { width, height } = canvasSize.value;
    const sphereRadius = Math.max(0, Math.min(width, height) * 0.405);
    const transform = createProjectionTransform(rotationLon.value, rotationLat.value, width / 2, height / 2, sphereRadius);
    for (const ring of landVectors) {
      appendLandRing(fill, 'fill', ring, transform);
    }
  }, Skia.Path.Make());

  const outlinePath = usePathValue((stroke) => {
    'worklet';
    const { width, height } = canvasSize.value;
    const sphereRadius = Math.max(0, Math.min(width, height) * 0.405);
    const transform = createProjectionTransform(rotationLon.value, rotationLat.value, width / 2, height / 2, sphereRadius);
    for (const ring of landVectors) {
      appendLandRing(stroke, 'stroke', ring, transform);
    }
  }, Skia.Path.Make());

  useEffect(() => {
    autoRotateEnabled.value = autoRotate && !reducedMotion;
    cancelAnimation(rotationLon);
    if (autoRotateEnabled.value) startIdleRotation(rotationLon);
    return () => cancelAnimation(rotationLon);
  }, [autoRotate, autoRotateEnabled, reducedMotion, rotationLon]);

  // Turn to the requested centre when it changes (e.g. once the flights have loaded), by the short way round.
  const centerLat = initialCenter.latitude;
  const centerLon = initialCenter.longitude;
  useEffect(() => {
    if (autoRotateEnabled.get()) return;
    const targetLat = Math.max(-ROTATION_LIMIT, Math.min(ROTATION_LIMIT, centerLat * DEGREES));
    const current = rotationLon.get();
    const delta = ((((centerLon * DEGREES - current) % TWO_PI) + 3 * Math.PI) % TWO_PI) - Math.PI;
    const timing = { duration: reducedMotion ? 0 : 900, easing: Easing.out(Easing.cubic) };
    rotationLon.set(withTiming(current + delta, timing));
    rotationLat.set(withTiming(targetLat, timing));
  }, [centerLat, centerLon, autoRotateEnabled, reducedMotion, rotationLat, rotationLon]);

  const dark = useColorScheme() !== 'light';
  const oceanColors = dark ? ['#48BFE2', '#12618D', '#0A2340'] : ['#A6E5F0', '#3EA4C4', '#1D5882'];
  const landColor = dark ? '#64C7A1' : '#338D76';
  const atmosphereColor = dark ? '#46D9F4' : '#26A8D8';

  return (
    <GestureHandlerRootView style={[styles.root, height === undefined ? styles.square : { height }, style]} accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel}>
      <GestureDetector gesture={pan}>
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
