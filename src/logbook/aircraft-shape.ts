/** Outline of an aircraft seen from above, nose up, drawn from its real proportions. SVG paths in metres, centred on 0,0. */
import type { AircraftModel } from '@planar/stats';

export interface AircraftOutline {
  wings: string;
  engines: string;
  body: string;
  cockpit: string;
}

const n = (value: number) => value.toFixed(2);

/** The same polygon on both sides of the fuselage; `points` go around the right-hand side. */
const mirrored = (points: readonly (readonly [number, number])[]) =>
  [1, -1].map((side) => `M${points.map(([x, y]) => `${n(x * side)} ${n(y)}`).join('L')}Z`).join('');

/** Vertical capsules on both sides. */
const capsules = (spots: readonly (readonly [number, number])[], width: number, length: number) =>
  spots
    .flatMap(([x, y]) => [x, -x].map((cx) => {
      const r = width / 2;
      const bend = r * 0.9;
      return `M${n(cx - r)} ${n(y + bend)}Q${n(cx - r)} ${n(y)} ${n(cx)} ${n(y)}Q${n(cx + r)} ${n(y)} ${n(cx + r)} ${n(y + bend)}L${n(cx + r * 0.7)} ${n(y + length)}L${n(cx - r * 0.7)} ${n(y + length)}Z`;
    }))
    .join('');

export function aircraftOutline({ length, span, engines, layout, wide }: Pick<AircraftModel, 'length' | 'span' | 'engines' | 'layout' | 'wide'>): AircraftOutline {
  const nose = -length / 2;
  const tail = length / 2;
  const half = span / 2;
  // A little wider than life, to stay readable at the size of a sticker.
  const w = (wide ? 6.6 : layout === 'delta' ? 3.4 : layout === 'prop' ? 3.2 : 4.6) / 2;
  const at = (ratio: number) => nose + length * ratio;

  const body =
    `M0 ${n(nose)}C${n(w * 0.75)} ${n(nose + w * 0.35)} ${n(w)} ${n(nose + w * 1.5)} ${n(w)} ${n(nose + w * 2.6)}` +
    `L${n(w)} ${n(at(0.7))}Q${n(w * 0.85)} ${n(at(0.88))} ${n(w * 0.22)} ${n(tail)}L${n(-w * 0.22)} ${n(tail)}Q${n(-w * 0.85)} ${n(at(0.88))} ${n(-w)} ${n(at(0.7))}` +
    `L${n(-w)} ${n(nose + w * 2.6)}C${n(-w)} ${n(nose + w * 1.5)} ${n(-w * 0.75)} ${n(nose + w * 0.35)} 0 ${n(nose)}Z`;
  const glass = nose + w * 1.05;
  const cockpit = `M${n(-w * 0.5)} ${n(glass + w * 0.35)}Q0 ${n(glass - w * 0.35)} ${n(w * 0.5)} ${n(glass + w * 0.35)}L${n(w * 0.62)} ${n(glass + w * 0.85)}Q0 ${n(glass + w * 0.35)} ${n(-w * 0.62)} ${n(glass + w * 0.85)}Z`;

  if (layout === 'delta') {
    const wing = (side: number) =>
      `M0 ${n(at(0.26))}Q${n(side * w * 1.6)} ${n(at(0.5))} ${n(side * half * 0.55)} ${n(at(0.68))}Q${n(side * half * 0.9)} ${n(at(0.78))} ${n(side * half)} ${n(at(0.9))}L0 ${n(at(0.94))}Z`;
    return { body, cockpit, wings: wing(1) + wing(-1), engines: capsules([[half * 0.36, at(0.78)], [half * 0.52, at(0.78)]], length * 0.032, length * 0.18) };
  }

  const prop = layout === 'prop';
  const rootAt = at(prop ? 0.38 : layout === 'tail' ? 0.42 : 0.33);
  const sweep = prop ? 0.04 : wide ? 0.62 : 0.5;
  const chord = length * (prop ? 0.1 : 0.2);
  const leading = (x: number) => rootAt + x * sweep;
  const wing: [number, number][] = [
    [0, rootAt],
    [half, leading(half)],
    [half, leading(half) + chord * (prop ? 0.6 : 0.22)],
    [half * 0.36, Math.max(rootAt + chord, leading(half * 0.36) + chord * (prop ? 0.9 : 0.62))],
    [0, rootAt + chord],
  ];
  const highTail = layout !== 'wing';
  const tailHalf = span * (prop ? 0.15 : 0.18);
  const tailAt = at(highTail ? 0.92 : 0.86);
  const plane: [number, number][] = [
    [0, tailAt],
    [tailHalf, tailAt + tailHalf * (prop ? 0.1 : 0.55)],
    [tailHalf, tailAt + tailHalf * (prop ? 0.1 : 0.55) + length * 0.035],
    [0, tailAt + length * 0.085],
  ];

  const width = length * (wide ? 0.068 : 0.075);
  const long = length * 0.13;
  let pods: string;
  if (layout === 'tail') pods = capsules([[w + width * 0.28, at(0.7)]], width * 0.9, long);
  else {
    const places = engines === 4 ? [0.32, 0.6] : [prop ? 0.3 : 0.34];
    pods = capsules(places.map((ratio) => [half * ratio, leading(half * ratio) - long * 0.55] as const), prop ? width * 0.75 : width, prop ? long * 1.4 : long);
    if (prop) {
      const hub = leading(half * 0.3) - long * 0.5;
      const blade = length * 0.075;
      pods += mirrored([[half * 0.3 - blade, hub], [half * 0.3 + blade, hub], [half * 0.3 + blade, hub + length * 0.014], [half * 0.3 - blade, hub + length * 0.014]]);
    }
  }
  return { body, cockpit, wings: mirrored(wing) + mirrored(plane), engines: pods };
}
