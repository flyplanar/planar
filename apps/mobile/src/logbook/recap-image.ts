import { FontEdging, ImageFormat, PaintStyle, Skia } from '@shopify/react-native-skia';
import { t } from '@/i18n';

export interface RecapImageContent {
  year: string;
  title: string;
  flights: string;
  distance: string;
  airborne: string;
  countries: string;
  airports: string;
  route: string;
  longest: string;
  shortest: string;
  companies: string;
  aircraft: string;
  brand: string;
}

/** Render a standalone annual recap image with Skia, ready for the native share sheet. */
export function createRecapPng(content: RecapImageContent): string {
  const width = 1080;
  const height = 1350;
  const surface = Skia.Surface.Make(width, height);
  if (!surface) throw new Error('Skia could not create the recap image surface');
  const canvas = surface.getCanvas();
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  canvas.clear(Skia.Color('#0E1A33'));

  const fill = (color: string) => {
    paint.setColor(Skia.Color(color));
    return paint;
  };
  canvas.drawRect(Skia.XYWHRect(0, 0, width, height), fill('#0E1A33'));
  canvas.drawCircle(920, 165, 210, fill('#173563'));
  canvas.drawCircle(920, 165, 155, fill('#1E4973'));
  canvas.drawCircle(920, 165, 104, fill('#267561'));
  canvas.drawCircle(920, 165, 106, fill('#FFFFFF'));
  const route = Skia.PathBuilder.Make();
  route.moveTo(820, 215);
  route.cubicTo(865, 30, 1020, 65, 1030, 155);
  paint.setColor(Skia.Color(content.brand));
  paint.setStyle(PaintStyle.Stroke);
  paint.setStrokeWidth(9);
  canvas.drawPath(route.build(), paint);
  paint.setStyle(PaintStyle.Fill);

  const drawText = (text: string, x: number, y: number, size: number, color: string, bold = false) => {
    const font = Skia.Font(undefined, size);
    font.setEdging(FontEdging.AntiAlias);
    if (bold) font.setEmbolden(true);
    canvas.drawText(text, x, y, fill(color), font);
  };
  const card = (x: number, y: number, w: number, h: number, color: string) => {
    canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(x, y, w, h), 34, 34), fill(color));
  };

  drawText('PLANAR', 76, 108, 36, '#58D5D0', true);
  drawText(content.year, 76, 290, 142, '#FFFFFF', true);
  drawText(content.title, 82, 356, 40, '#C7D7EE');

  card(70, 420, 940, 248, '#17304F');
  drawText(content.flights, 105, 560, 112, '#FFFFFF', true);
  drawText(content.distance, 515, 520, 54, '#58D5D0', true);
  drawText(content.airborne, 515, 602, 48, '#A6E5A8', true);

  const metrics = [
    [content.countries, '#FFAF78'],
    [content.airports, '#74D1EA'],
    [content.route, '#FFE28A'],
    [content.longest, '#B6E3A0'],
    [content.shortest, '#FF9FC2'],
    [content.companies, '#AABEFF'],
    [content.aircraft, '#83D8C6'],
  ] as const;
  let y = 735;
  for (const [label, accent] of metrics) {
    if (!label) continue;
    card(70, y, 940, 72, '#162944');
    canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(91, y + 20, 10, 32), 5, 5), fill(accent));
    drawText(label.slice(0, 64), 132, y + 48, 29, '#FFFFFF', true);
    y += 86;
  }
  drawText(t('logbook.recapSubtitle'), 76, 1300, 24, '#8FA4C2');

  surface.flush();
  const image = surface.makeImageSnapshot();
  const base64 = image.encodeToBase64(ImageFormat.PNG);
  image.dispose();
  surface.dispose();
  return base64;
}
