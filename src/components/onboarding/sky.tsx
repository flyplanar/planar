import {
  BlurMask,
  Circle,
  Group,
  interpolateColors,
  LinearGradient,
  Path,
  Points,
  Rect,
  RoundedRect,
  vec,
} from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { Extrapolation, interpolate, useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { brand } from '@/theme/brand';
import { CLOUD_BACK, CLOUD_FRONT, cloudLayer, PAGES, PLANE, SKY, starField } from './scene';

const TOP = SKY.map((s) => s[0]);
const MIDDLE = SKY.map((s) => s[1]);
const BOTTOM = SKY.map((s) => s[2]);
const BOTTOM_CLEAR = BOTTOM.map((hex) => `${hex}00`);

interface SceneProps {
  /** Position between pages, 0 to 4. */
  page: SharedValue<number>;
  /** 0 while seated in the cabin, 1 once through the window. */
  through: SharedValue<number>;
  /** Milliseconds, frozen for people who prefer reduced motion. */
  clock: SharedValue<number>;
  width: number;
  height: number;
}

function Clouds({ page, clock, width, height, colors, size, count, seed, depth, y }: Omit<SceneProps, 'through'> & {
  colors: string[];
  size: number;
  count: number;
  seed: number;
  /** How fast the layer goes by: near clouds move more than far ones. */
  depth: number;
  /** Height on screen at each page, as a fraction of it. */
  y: number[];
}) {
  const tile = width * 1.8;
  const path = useMemo(() => cloudLayer(tile, count, size, seed), [tile, count, size, seed]);
  const transform = useDerivedValue(() => {
    const travelled = page.value * width * depth + clock.value * 0.012 * depth;
    return [{ translateX: -(travelled % tile) }, { translateY: interpolate(page.value, PAGES, y, Extrapolation.CLAMP) * height }];
  });
  const color = useDerivedValue(() => interpolateColors(page.value, PAGES, colors));
  return (
    <Group transform={transform}>
      <Path path={path} color={color} />
    </Group>
  );
}

function Plane({ page, through, clock, width, height }: SceneProps) {
  const transform = useDerivedValue(() => {
    const p = page.value;
    const scale = interpolate(p, PAGES, [1.3, 1.75, 0.5, 0.6, 1.25], Extrapolation.CLAMP) * Math.min(1.15, width / 390);
    const x = interpolate(p, PAGES, [0.4, 0.5, 0.98, -0.3, 0.42], Extrapolation.CLAMP) * width;
    const y = interpolate(p, PAGES, [0.25, 0.27, 0.1, 0.2, 0.3], Extrapolation.CLAMP) * height;
    // Flies in from the left as the camera goes through the window.
    const entry = (1 - through.value) * -width;
    return [
      { translateX: x + entry },
      { translateY: y - entry * 0.18 + Math.sin(clock.value / 900) * 5 },
      { rotate: interpolate(p, PAGES, [-0.2, 0, -0.35, 0, 0.09], Extrapolation.CLAMP) },
      { scale },
      { translateX: -62 },
      { translateY: -26 },
    ];
  });
  const opacity = useDerivedValue(() => interpolate(page.value, [1.4, 1.85, 3.15, 3.6], [1, 0, 0, 1], Extrapolation.CLAMP));
  return (
    <Group transform={transform} opacity={opacity}>
      {[19, 30].map((y) => (
        <RoundedRect key={y} x={-420} y={y} width={430} height={3.4} r={1.7}>
          <LinearGradient start={vec(-420, 0)} end={vec(10, 0)} colors={['#FFFFFF00', '#FFFFFFB8']} />
        </RoundedRect>
      ))}
      <Path path={PLANE.tail} color="#C9D7EE" />
      <Path path={PLANE.fin}>
        <LinearGradient start={vec(2, -8)} end={vec(34, 16)} colors={[...brand.sunset]} />
      </Path>
      <Path path={PLANE.body} color="#FFFFFF" />
      <Path path={PLANE.belly} color="#DCE6F6" />
      <Path path={PLANE.windows} color="#1D3A6B" />
      <Path path={PLANE.cockpit} color="#1D3A6B" />
      <Path path={PLANE.engine} color="#9DB2D6" />
      <Path path={PLANE.wing} color="#B9C9E6" />
    </Group>
  );
}

/** The whole sky: light, sun, stars, clouds and the plane. */
export function Sky(props: SceneProps) {
  const { page, clock, width, height } = props;
  const sky = useDerivedValue(() => [
    interpolateColors(page.value, PAGES, TOP),
    interpolateColors(page.value, PAGES, MIDDLE),
    interpolateColors(page.value, PAGES, BOTTOM),
  ]);
  const haze = useDerivedValue(() => {
    const solid = interpolateColors(page.value, PAGES, BOTTOM);
    return [interpolateColors(page.value, PAGES, BOTTOM_CLEAR), solid, solid];
  });
  const stars = useMemo(() => starField(width, height * 0.7, 90), [width, height]);
  const starOpacity = useDerivedValue(() => interpolate(page.value, [1.2, 2, 3, 4], [0, 0.9, 0.6, 0.18], Extrapolation.CLAMP));
  const sun = useDerivedValue(() =>
    vec(interpolate(page.value, PAGES, [0.74, 0.2, -0.1, 0.9, 0.62]) * width, interpolate(page.value, PAGES, [0.33, 0.13, -0.2, 0.75, 0.36]) * height),
  );
  const sunRadius = useDerivedValue(() => interpolate(page.value, PAGES, [54, 34, 30, 40, 74]));
  const glowRadius = useDerivedValue(() => sunRadius.value * 1.9);

  return (
    <Group>
      <Rect x={0} y={0} width={width} height={height}>
        <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={sky} positions={[0, 0.46, 0.86]} />
      </Rect>
      <Group opacity={starOpacity}>
        <Points points={stars} mode="points" color="#FFFFFF" style="stroke" strokeWidth={2.2} strokeCap="round" />
      </Group>
      <Circle c={sun} r={glowRadius} color="#FFE7A8" opacity={0.42}>
        <BlurMask blur={42} style="normal" />
      </Circle>
      <Circle c={sun} r={sunRadius} color="#FFF3CF" />
      <Clouds page={page} clock={clock} width={width} height={height} colors={CLOUD_BACK} size={46} count={5} seed={11} depth={0.35} y={[0.4, 0.4, 1.05, 0.62, 0.43]} />
      <Plane {...props} />
      <Clouds page={page} clock={clock} width={width} height={height} colors={CLOUD_FRONT} size={74} count={4} seed={29} depth={0.9} y={[0.52, 0.47, 1.25, 0.7, 0.5]} />
      {/* Haze the clouds sink into, so the words below always sit on a plain colour. */}
      <Rect x={0} y={height * 0.4} width={width} height={height * 0.6}>
        <LinearGradient start={vec(0, height * 0.4)} end={vec(0, height)} colors={haze} positions={[0, 0.42, 1]} />
      </Rect>
    </Group>
  );
}
