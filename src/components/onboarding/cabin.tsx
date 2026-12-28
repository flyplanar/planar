import { Group, LinearGradient, Path, RadialGradient, RoundedRect, Skia, vec } from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { Extrapolation, interpolate, useDerivedValue, type SharedValue } from 'react-native-reanimated';
import type { CabinWindow } from './scene';

const WALL = '#1A2236';

/** Frame around a window: a soft bevel that catches the light, then the dark rubber seal. */
function Frame({ x, y, width, height, radius }: Pick<CabinWindow, 'x' | 'y' | 'width' | 'height' | 'radius'>) {
  return (
    <>
      <RoundedRect x={x - 26} y={y - 26} width={width + 52} height={height + 52} r={radius + 24} style="stroke" strokeWidth={2} color="#FFFFFF12" />
      <RoundedRect x={x - 9} y={y - 9} width={width + 18} height={height + 18} r={radius + 9} style="stroke" strokeWidth={18}>
        <LinearGradient start={vec(x, y - 18)} end={vec(x, y + height + 18)} colors={['#141B2C', '#36425F']} />
      </RoundedRect>
      <RoundedRect x={x} y={y} width={width} height={height} r={radius} style="stroke" strokeWidth={3} color="#0B101C" />
    </>
  );
}

/** A closed blind, with its ribs and the lip fingers pull on. */
function Blind({ x, y, width, height }: Pick<CabinWindow, 'x' | 'y' | 'width' | 'height'>) {
  const ribs = Array.from({ length: 7 }, (_, i) => y + ((i + 1) * height) / 8.6);
  return (
    <>
      <RoundedRect x={x} y={y} width={width} height={height} r={0}>
        <LinearGradient start={vec(x, y)} end={vec(x, y + height)} colors={['#7E8BA8', '#A9B4CB']} />
      </RoundedRect>
      {ribs.map((rib) => (
        <RoundedRect key={rib} x={x} y={rib} width={width} height={1.5} r={0} color="#5C6886" opacity={0.55} />
      ))}
      <RoundedRect x={x} y={y + height - 26} width={width} height={26} r={0} color="#C5CEDF" />
      <RoundedRect x={x + width / 2 - 26} y={y + height - 16} width={52} height={6} r={3} color="#6A7693" />
    </>
  );
}

/** The dark cabin: a wall with our window in it and the neighbours' closed ones. */
export function Cabin({ window: w, open, through, width, height }: {
  window: CabinWindow;
  /** How far the blind is up, 0 to 1. */
  open: SharedValue<number>;
  /** 0 seated, 1 once the camera has gone through the window. */
  through: SharedValue<number>;
  width: number;
  height: number;
}) {
  const { wall, hole } = useMemo(() => {
    const opening = Skia.RRectXY(Skia.XYWHRect(w.x, w.y, w.width, w.height), w.radius, w.radius);
    const outer = Skia.PathBuilder.Make();
    outer.addRect(Skia.XYWHRect(-width, -height, width * 3, height * 3));
    const inner = Skia.PathBuilder.Make();
    inner.addRRect(opening);
    // The wall is everything but the opening; also used the other way round to clip the blind.
    return { wall: outer.build(), hole: inner.build() };
  }, [w, width, height]);
  const camera = useDerivedValue(() => [{ scale: 1 + through.value * through.value * 5 }]);
  const opacity = useDerivedValue(() => interpolate(through.value, [0.45, 0.85], [1, 0], Extrapolation.CLAMP));
  // The spring overshoots when the blind drops: it bounces on the sill instead of sinking below it.
  const lifted = useDerivedValue(() => Math.abs(open.value));
  const blind = useDerivedValue(() => [{ translateY: -lifted.value * (w.height + 4) }]);
  const light = useDerivedValue(() => 0.08 + lifted.value * 0.8);
  const spacing = w.width + 88;

  return (
    <Group transform={camera} origin={vec(w.centerX, w.centerY)} opacity={opacity}>
      <Group clip={hole}>
        <Group transform={blind}>
          <Blind {...w} />
        </Group>
      </Group>
      <Group clip={hole} invertClip>
        <Path path={wall} color={WALL} />
        {/* Daylight spilling on the wall as the blind goes up. */}
        <Path path={wall} opacity={light}>
          <RadialGradient c={vec(w.centerX, w.centerY)} r={w.height * 1.35} colors={['#FFB27A', '#C2477F88', '#1A223600']} positions={[0.25, 0.55, 1]} />
        </Path>
      </Group>
      {[-spacing, spacing].map((dx) => (
        <Group key={dx}>
          <Group clip={Skia.RRectXY(Skia.XYWHRect(w.x + dx, w.y, w.width, w.height), w.radius, w.radius)} opacity={0.5}>
            <Blind {...w} x={w.x + dx} />
          </Group>
          <Frame {...w} x={w.x + dx} />
        </Group>
      ))}
      <Frame {...w} />
    </Group>
  );
}
