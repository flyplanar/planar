import { Canvas, Circle, DashPathEffect, Group, interpolateColors, LinearGradient, Path, Points, Rect, RoundedRect, Skia, useClock, vec } from '@shopify/react-native-skia';
import { useEffect, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { useDerivedValue, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { cloudLayer, PLANE, starField } from '@/components/onboarding/scene';
import { brand } from '@/theme/brand';

/** Dark while the instance does not answer, sunset once the tower is awake. */
const SKY = {
  top: ['#0B1428', '#12214A'],
  middle: ['#15264A', '#B8457F'],
  bottom: ['#2A4576', brand.sunset[0]],
};
const LAMPS = 9;
/** One plane every few seconds, the second one flying home to the phone. */
const FLIGHTS = [
  { offset: 0, back: false },
  { offset: 0.5, back: true },
];
const LEG_MS = 7000;

type Point = { x: number; y: number };

/** A cubic curve: start, two handles, end. */
type Route = readonly [Point, Point, Point, Point];

function onRoute([a, b, c, d]: Route, t: number) {
  'worklet';
  const u = 1 - t;
  const along = (p: number, q: number, r: number, e: number) => u * u * u * p + 3 * u * u * t * q + 3 * u * t * t * r + t * t * t * e;
  const speed = (p: number, q: number, r: number, e: number) => u * u * (q - p) + 2 * u * t * (r - q) + t * t * (e - r);
  return {
    x: along(a.x, b.x, c.x, d.x),
    y: along(a.y, b.y, c.y, d.y),
    // Read from left to right whatever the way, so the plane flying back only has to be mirrored.
    angle: Math.atan(speed(a.y, b.y, c.y, d.y) / speed(a.x, b.x, c.x, d.x)),
  };
}

/** Leaves and arrives almost level, like a plane does. */
const levelRoute = (from: Point, to: Point, lift: number): Route => {
  const reach = (to.x - from.x) * 0.45;
  return [from, { x: from.x + reach, y: from.y - lift }, { x: to.x - reach, y: to.y - lift }, to];
};

interface Motion {
  /** 0 asleep, 1 awake. */
  lit: SharedValue<number>;
  /** Milliseconds, frozen for people who prefer reduced motion. */
  clock: SharedValue<number>;
}

function Courier({ lit, clock, route, offset, back }: Motion & { route: Route; offset: number; back: boolean }) {
  const at = useDerivedValue(() => {
    const t = (clock.value / LEG_MS + offset + 0.3) % 1;
    return { t, ...onRoute(route, t) };
  });
  const transform = useDerivedValue(() => [
    { translateX: at.value.x },
    { translateY: at.value.y },
    { rotate: at.value.angle },
    { scaleX: back ? -0.3 : 0.3 },
    { scaleY: 0.3 },
    { translateX: -62 },
    { translateY: -26 },
  ]);
  // Comes out from behind the phone and goes behind the tower: the fade only hides the wing tips.
  const opacity = useDerivedValue(() => lit.value * Math.min(1, at.value.t * 14, (1 - at.value.t) * 14));
  return (
    <Group transform={transform} opacity={opacity}>
      <Path path={PLANE.tail} color="#C9D7EE" />
      <Path path={PLANE.fin} color={brand.lagoon[0]} />
      <Path path={PLANE.body} color="#FFFFFF" />
      <Path path={PLANE.windows} color="#1D3A6B" />
      <Path path={PLANE.wing} color="#B9C9E6" />
    </Group>
  );
}

/** Runway lamps that light up one after the other towards the tower. */
function Lamp({ lit, clock, x, y, index }: Motion & { x: number; y: number; index: number }) {
  const opacity = useDerivedValue(() => {
    const phase = (((clock.value / 1400 - index / LAMPS) % 1) + 1) % 1;
    return 0.2 + lit.value * 0.8 * Math.max(0.25, 1 - phase * 1.6);
  });
  return <Circle cx={x} cy={y} r={2.2} color="#FFE7A8" opacity={opacity} />;
}

/** Ripples of the antenna. */
function Ripple({ lit, clock, x, y, offset }: Motion & { x: number; y: number; offset: number }) {
  const phase = useDerivedValue(() => (clock.value / 2600 + offset + 0.35) % 1);
  const r = useDerivedValue(() => 5 + phase.value * 30);
  const opacity = useDerivedValue(() => lit.value * (1 - phase.value) * 0.75);
  return <Circle cx={x} cy={y} r={r} style="stroke" strokeWidth={2} color="#FFFFFF" opacity={opacity} />;
}

function Scene({ width, height, lit, clock }: Motion & { width: number; height: number }) {
  const ground = height * 0.87;
  const tower = { x: width * 0.8, cab: Math.max(height * 0.48, 80) };
  const phone = { x: width * 0.15, top: ground - 50 };
  // Two routes, so the planes never meet: out on the high one, home on the low one.
  const routes = useMemo(
    () => ({
      out: levelRoute({ x: phone.x, y: phone.top }, { x: tower.x, y: tower.cab + 8 }, 14),
      home: levelRoute({ x: tower.x, y: tower.cab + 46 }, { x: phone.x, y: phone.top + 32 }, 6),
    }),
    [phone.x, phone.top, tower.x, tower.cab],
  );

  const shapes = useMemo(() => {
    const lines = Skia.PathBuilder.Make();
    for (const [a, b, c, d] of [routes.out, routes.home]) lines.moveTo(a.x, a.y).cubicTo(b.x, b.y, c.x, c.y, d.x, d.y);
    const route = lines.build();
    const hills = Skia.PathBuilder.Make()
      .moveTo(0, ground)
      .cubicTo(width * 0.16, ground - 24, width * 0.3, ground - 22, width * 0.45, ground - 9)
      .cubicTo(width * 0.6, ground + 4, width * 0.72, ground - 30, width, ground - 14)
      .lineTo(width, height)
      .lineTo(0, height)
      .close()
      .build();
    const trunk = Skia.PathBuilder.Make()
      .moveTo(tower.x - 9, tower.cab + 24)
      .lineTo(tower.x + 9, tower.cab + 24)
      .lineTo(tower.x + 14, ground + 2)
      .lineTo(tower.x - 14, ground + 2)
      .close()
      .build();
    const glass = Skia.PathBuilder.Make()
      .moveTo(tower.x - 27, tower.cab)
      .lineTo(tower.x + 27, tower.cab)
      .lineTo(tower.x + 19, tower.cab + 19)
      .lineTo(tower.x - 19, tower.cab + 19)
      .close()
      .build();
    // No star behind the title.
    return { route, hills, trunk, glass, clouds: cloudLayer(width * 1.6, 4, 24, 41), stars: starField(width, height * 0.6, 60).filter((star) => star.y > 58) };
  }, [width, height, ground, routes, tower.x, tower.cab]);

  const sky = useDerivedValue(() => [
    interpolateColors(lit.value, [0, 1], SKY.top),
    interpolateColors(lit.value, [0, 1], SKY.middle),
    interpolateColors(lit.value, [0, 1], SKY.bottom),
  ]);
  const starOpacity = useDerivedValue(() => 0.85 - lit.value * 0.5);
  const cloudOpacity = useDerivedValue(() => 0.1 + lit.value * 0.28);
  const drift = useDerivedValue(() => [{ translateX: -((clock.value * 0.006) % (width * 1.6)) }, { translateY: height * 0.52 }]);
  const glass = useDerivedValue(() => interpolateColors(lit.value, [0, 1], ['#33507F', '#FFE9A8']));
  const routeOpacity = useDerivedValue(() => 0.25 + lit.value * 0.35);
  const beacon = useDerivedValue(() => 0.25 + lit.value * (0.45 + 0.3 * Math.sin(clock.value / 260)));
  const mast = tower.cab - 26;

  return (
    <>
      <Rect x={0} y={0} width={width} height={height}>
        <LinearGradient start={vec(0, 0)} end={vec(0, ground)} colors={sky} positions={[0, 0.62, 1]} />
      </Rect>
      <Group opacity={starOpacity}>
        <Points points={shapes.stars} mode="points" color="#FFFFFF" style="stroke" strokeWidth={1.8} strokeCap="round" />
      </Group>
      <Group transform={drift} opacity={cloudOpacity}>
        <Path path={shapes.clouds} color="#FFFFFF" />
      </Group>
      <Path path={shapes.route} style="stroke" strokeWidth={1.8} strokeCap="round" color="#FFFFFF" opacity={routeOpacity}>
        <DashPathEffect intervals={[0.1, 6]} />
      </Path>

      <Path path={shapes.hills} color="#0C1730" />
      {Array.from({ length: LAMPS }, (_, i) => (
        <Lamp key={i} lit={lit} clock={clock} index={i} x={width * (0.27 + (i * 0.42) / (LAMPS - 1))} y={ground + (height - ground) * 0.45} />
      ))}

      {FLIGHTS.map((flight) => (
        <Courier key={flight.offset} lit={lit} clock={clock} route={flight.back ? routes.home : routes.out} {...flight} />
      ))}

      {[0, 0.5].map((offset) => (
        <Ripple key={offset} lit={lit} clock={clock} x={tower.x} y={mast} offset={offset} />
      ))}
      <RoundedRect x={tower.x - 1.25} y={mast} width={2.5} height={20} r={1} color="#DCE6F6" />
      <Path path={shapes.trunk}>
        <LinearGradient start={vec(tower.x - 14, 0)} end={vec(tower.x + 14, 0)} colors={['#F4F7FC', '#A9B9D6']} />
      </Path>
      <Path path={shapes.glass} color={glass} />
      {[-9, 0, 9].map((x) => (
        <Rect key={x} x={tower.x + x - 0.75} y={tower.cab} width={1.5} height={19} color="#22365F" opacity={0.55} />
      ))}
      <RoundedRect x={tower.x - 30} y={tower.cab - 6} width={60} height={7} r={3.5} color={brand.sunset[1]} />
      <RoundedRect x={tower.x - 21} y={tower.cab + 18} width={42} height={6} r={3} color="#DCE6F6" />
      <Circle cx={tower.x} cy={mast} r={4} color="#FF5F6D" />
      <Circle cx={tower.x} cy={mast} r={9} color="#FF5F6D" opacity={beacon} />

      <Group transform={[{ rotate: -0.1 }]} origin={vec(phone.x, ground)}>
        <RoundedRect x={phone.x - 15} y={phone.top} width={30} height={56} r={7} color="#F4F7FC" />
        <RoundedRect x={phone.x - 12.5} y={phone.top + 2.5} width={25} height={51} r={5}>
          <LinearGradient start={vec(phone.x, phone.top)} end={vec(phone.x, phone.top + 56)} colors={[...brand.lagoon]} />
        </RoundedRect>
        <RoundedRect x={phone.x - 4.5} y={phone.top + 5} width={9} height={2.8} r={1.4} color="#0E1A33" />
        {[20, 28, 36].map((y, i) => (
          <RoundedRect key={y} x={phone.x - 8} y={phone.top + y} width={16 - i * 4} height={3.6} r={1.8} color="#FFFFFF" opacity={0.85} />
        ))}
      </Group>
    </>
  );
}

/** The phone and its control tower, the instance, with planes going back and forth between them. Decorative. */
export function TowerScene({ width, height, awake }: { width: number; height: number; awake: boolean }) {
  const reducedMotion = useReducedMotion();
  const running = useClock();
  const clock = useDerivedValue(() => (reducedMotion ? 0 : running.get()));
  const lit = useSharedValue(awake ? 1 : 0);
  useEffect(() => {
    lit.set(withTiming(awake ? 1 : 0, { duration: 900 }));
  }, [awake, lit]);
  if (!width || !height) return null;
  // The taller the card, the bigger the tower: the scene is drawn for about 240 points.
  const scale = Math.min(1.5, Math.max(1, height / 240));
  return (
    <Canvas style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Group transform={[{ scale }]}>
        <Scene width={width / scale} height={height / scale} lit={lit} clock={clock} />
      </Group>
    </Canvas>
  );
}
