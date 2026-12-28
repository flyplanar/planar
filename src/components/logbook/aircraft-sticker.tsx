import type { AircraftMaker, AircraftModel } from '@planar/stats';
import { Canvas, Group, LinearGradient, Path, Shadow, Skia, vec, type SkPath } from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { aircraftOutline } from '@/logbook/aircraft-shape';
import { brand } from '@/theme/brand';
import { useTheme } from '@/theme/use-theme';

const COLORS: Record<AircraftMaker, readonly [string, string]> = {
  airbus: brand.lagoon,
  boeing: brand.sunset,
  embraer: brand.meadow,
  regional: brand.dusk,
  other: ['#A78BFA', '#6D3BEB'],
};

/** Side of the square given to each sticker. */
export const STICKER_SIZE = 108;
/** Points of the longest side: a small regional aircraft stays readable, an A380 still looks huge next to it. */
const SMALLEST = 60;
const LARGEST = 92;
/** White edge left around the aircraft, half of it on each side of its outline. */
const BORDER = 9;
const TILT = Math.PI / 7;

/** Paths in metres, and the points one metre takes on the sticker. */
interface Drawing {
  all: SkPath;
  wings: SkPath;
  engines: SkPath;
  body: SkPath;
  cockpit: SkPath;
  scale: number;
  extent: number;
}

const path = (svg: string) => Skia.Path.MakeFromSVGString(svg)!;

function draw(model: AircraftModel): Drawing {
  const { wings, engines, body, cockpit } = aircraftOutline(model);
  const longest = Math.max(model.length, model.span);
  const size = SMALLEST + (LARGEST - SMALLEST) * Math.min(1, Math.max(0, (longest - 25) / 55));
  return {
    all: path(wings + engines + body),
    wings: path(wings),
    engines: path(engines),
    body: path(body),
    cockpit: path(cockpit),
    scale: size / longest,
    extent: longest / 2,
  };
}

/** One row of stickers: a die-cut aircraft when it was flown, a grey shadow of it when it was not. */
export function StickerRow({ models, collected, cell }: { models: readonly AircraftModel[]; collected: ReadonlySet<string>; cell: number }) {
  const { colors, scheme } = useTheme();
  const drawings = useMemo(() => models.map(draw), [models]);
  return (
    // Drawn anew with the theme: a canvas whose colours change while its tab is hidden can come back blank.
    <Canvas key={scheme} style={styles.canvas} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {models.map((model, index) => {
        const { all, wings, engines, body, cockpit, scale, extent } = drawings[index]!;
        const [from, to] = COLORS[model.maker];
        const paint = <LinearGradient start={vec(-extent, -extent)} end={vec(extent, extent)} colors={[from, to]} />;
        return (
          <Group key={model.id} transform={[{ translateX: cell * (index + 0.5) }, { translateY: STICKER_SIZE / 2 }, { rotate: TILT }, { scale }]}>
            {collected.has(model.id) ? (
              <>
                <Path path={all} style="stroke" strokeWidth={BORDER / scale} strokeJoin="round" color="#FFFFFF">
                  {/* The light comes from above the page, whatever the tilt of the sticker. */}
                  <Shadow dx={(2 * Math.sin(TILT)) / scale} dy={(2 * Math.cos(TILT)) / scale} blur={3 / scale} color={scheme === 'dark' ? '#000000AA' : '#0B122044'} />
                </Path>
                <Path path={all} color="#FFFFFF" />
                <Path path={engines} color={to} />
                <Path path={wings}>{paint}</Path>
                <Path path={body}>{paint}</Path>
                <Path path={body} color="#FFFFFF" opacity={0.45} />
                <Path path={cockpit} color="#0E1A33" />
              </>
            ) : (
              // One by one: filled together, the parts would cut holes where they overlap.
              [wings, engines, body].map((part, i) => <Path key={i} path={part} color={colors.border} />)
            )}
          </Group>
        );
      })}
    </Canvas>
  );
}

const styles = StyleSheet.create({ canvas: { height: STICKER_SIZE } });
