/** The logbook as a picture to share: the globe with the real routes, then the figures that matter. */
import { BlurStyle, ImageFormat, matchFont, PaintStyle, Skia, StrokeCap, TileMode, vec, type SkFont } from '@shopify/react-native-skia';
import { createGlobeProjection, projectGlobeVector } from '@planar/stats';
import { Platform } from 'react-native';
import { PLANE, starField } from '@/components/onboarding/scene';
import { EARTH_LAND_RINGS } from '@/components/logbook/earth-land';
import { appendLandRing, appendRoute, sampleRoute, toUnitVector, type GlobeAirport, type GlobeCoordinate, type GlobeRoute } from '@/components/logbook/globe';
import { brand } from '@/theme/brand';

export interface RecapImageContent {
  /** "2026", or "All flights". */
  period: string;
  distance: string;
  distanceLabel: string;
  /** Four figures at most. */
  stats: readonly { value: string; label: string }[];
  /** One closing line, e.g. the longest flight. */
  highlight: string;
  routes: readonly GlobeRoute[];
  airports: readonly GlobeAirport[];
  /** Point of the globe facing the viewer. */
  center: GlobeCoordinate;
}

const WIDTH = 1080;
const HEIGHT = 1350;
const MARGIN = 80;
const DEGREES = Math.PI / 180;

// Skia has no default font: name families that ship with each system.
const DISPLAY = Platform.select({ ios: 'Arial Rounded MT Bold', default: 'sans-serif' });
const TEXT = Platform.select({ ios: 'Helvetica Neue', default: 'sans-serif' });

/** These fonts lack the narrow spaces of formatted numbers and the arrow, and Skia has no fallback. */
const drawable = (text: string) => text.replace(/[\u2009\u202f]/g, '\u00a0').replace(/\s*→\s*/g, '–');

/** A route flown many times, in either direction, is drawn once: its glow would pile up. */
function distinctRoutes(routes: readonly GlobeRoute[]): GlobeRoute[] {
  const seen = new Set<string>();
  return routes.filter(({ coordinates }) => {
    const ends = [coordinates[0], coordinates.at(-1)].map((c) => (c ? `${c.latitude.toFixed(1)},${c.longitude.toFixed(1)}` : ''));
    const key = ends.sort().join('|');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Render the recap as a base64 PNG, ready for the share sheet. */
export function createRecapPng(input: RecapImageContent): string {
  const content: RecapImageContent = {
    ...input,
    period: drawable(input.period),
    distance: drawable(input.distance),
    highlight: drawable(input.highlight),
    stats: input.stats.map(({ value, label }) => ({ value: drawable(value), label: drawable(label) })),
    routes: distinctRoutes(input.routes),
  };
  const surface = Skia.Surface.Make(WIDTH, HEIGHT);
  if (!surface) throw new Error('Skia could not create the recap image surface');
  const canvas = surface.getCanvas();
  const color = (value: string, alpha = 1) => {
    const paint = Skia.Paint();
    paint.setAntiAlias(true);
    paint.setColor(Skia.Color(value));
    paint.setAlphaf(alpha);
    return paint;
  };
  const widthOf = (font: SkFont, value: string) => font.measureText(value).width;
  /** Largest size at most `size` at which the text fits. */
  const fitted = (value: string, family: string, size: number, maxWidth: number) => {
    const font = matchFont({ fontFamily: family, fontSize: size, fontWeight: 'bold' });
    const width = widthOf(font, value);
    if (width > maxWidth) font.setSize((size * maxWidth) / width);
    return font;
  };

  // Evening sky, from the stars to the last light.
  const sky = color('#FFFFFF');
  sky.setShader(Skia.Shader.MakeLinearGradient(vec(0, 0), vec(0, HEIGHT), ['#0B0A24', '#33246E', '#B23F78'].map((c) => Skia.Color(c)), [0, 0.52, 1], TileMode.Clamp));
  canvas.drawRect(Skia.XYWHRect(0, 0, WIDTH, HEIGHT), sky);
  for (const [index, star] of starField(WIDTH, 760, 110).entries()) canvas.drawCircle(star.x, star.y, 1.4 + (index % 3) * 0.7, color('#FFFFFF', 0.7));

  // Header: wordmark and period.
  canvas.save();
  canvas.translate(MARGIN, 76);
  canvas.scale(0.62, 0.62);
  for (const [path, tint] of [[PLANE.tail, '#C9D7EE'], [PLANE.fin, brand.sunset[0]], [PLANE.body, '#FFFFFF'], [PLANE.engine, '#9DB2D6'], [PLANE.wing, '#B9C9E6'], [PLANE.windows, '#33246E'], [PLANE.cockpit, '#33246E']] as const) {
    canvas.drawPath(path, color(tint));
  }
  canvas.restore();
  const header = matchFont({ fontFamily: DISPLAY, fontSize: 40, fontWeight: 'bold' });
  canvas.drawText('Planar', MARGIN + 96, 107, color('#FFFFFF'), header);
  canvas.drawText(content.period, WIDTH - MARGIN - widthOf(header, content.period), 107, color('#FFFFFF', 0.85), header);

  // The globe, turned towards the flights.
  const radius = 345;
  const cx = WIDTH / 2;
  const cy = 520;
  const projection = createGlobeProjection(content.center.longitude * DEGREES, content.center.latitude * DEGREES, cx, cy, radius);
  const glow = color('#46D9F4', 0.4);
  glow.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 34, true));
  canvas.drawCircle(cx, cy, radius + 6, glow);
  const ocean = color('#FFFFFF');
  ocean.setShader(
    Skia.Shader.MakeRadialGradient(vec(cx - radius * 0.34, cy - radius * 0.38), radius * 1.55, ['#48BFE2', '#12618D', '#0A2340'].map((c) => Skia.Color(c)), [0, 0.58, 1], TileMode.Clamp),
  );
  canvas.drawCircle(cx, cy, radius, ocean);
  const land = Skia.PathBuilder.Make();
  for (const ring of EARTH_LAND_RINGS) {
    appendLandRing(land, 'fill', ring.map(([longitude, latitude]) => toUnitVector({ longitude: longitude!, latitude: latitude! })), projection);
  }
  canvas.drawPath(land.build(), color('#64C7A1'));
  const stroke = (tint: string, width: number, alpha: number) => {
    const paint = color(tint, alpha);
    paint.setStyle(PaintStyle.Stroke);
    paint.setStrokeWidth(width);
    paint.setStrokeCap(StrokeCap.Round);
    return paint;
  };
  for (const route of content.routes) {
    const builder = Skia.PathBuilder.Make();
    appendRoute(builder, sampleRoute(route.coordinates), projection);
    const path = builder.build();
    canvas.drawPath(path, stroke(route.color, 15, 0.22));
    canvas.drawPath(path, stroke(route.color, 5.5, 1));
  }
  for (const airport of content.airports) {
    const point = projectGlobeVector(toUnitVector(airport), projection);
    if (point.depth >= 0) canvas.drawCircle(point.x, point.y, 8, color('#FFFFFF'));
  }

  // The headline figure.
  const available = WIDTH - 2 * MARGIN;
  canvas.drawText(content.distance, MARGIN, 1030, color('#FFFFFF'), fitted(content.distance, DISPLAY, 128, available));
  canvas.drawText(content.distanceLabel, MARGIN + 4, 1080, color('#FFFFFF', 0.86), matchFont({ fontFamily: TEXT, fontSize: 34, fontWeight: '500' }));

  const column = available / content.stats.length;
  for (const [index, stat] of content.stats.entries()) {
    const x = MARGIN + index * column;
    canvas.drawText(stat.value, x, 1192, color('#FFFFFF'), fitted(stat.value, DISPLAY, 58, column - 24));
    canvas.drawText(stat.label, x + 2, 1230, color('#FFFFFF', 0.86), fitted(stat.label, TEXT, 27, column - 24));
  }
  if (content.highlight) canvas.drawText(content.highlight, MARGIN + 2, 1296, color('#FFFFFF'), fitted(content.highlight, TEXT, 31, available));

  surface.flush();
  const image = surface.makeImageSnapshot();
  const base64 = image.encodeToBase64(ImageFormat.PNG);
  image.dispose();
  surface.dispose();
  return base64;
}
