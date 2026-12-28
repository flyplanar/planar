/**
 * Planar's own colourful identity: warm sunset gradients for heroes, a sky cyan for routes,
 * mint for "on time" and coral for "late". Gradients use React Native's native CSS
 * `backgroundImage` (no extra native module).
 */
import type { Scheme } from './tokens';

export const brand = {
  sunset: ['#FF9A3C', '#FF5F6D'],
  dusk: ['#FF5F6D', '#C2477F'],
  lagoon: ['#18C8E8', '#3A7BFF'],
  meadow: ['#B7EB34', '#2ED3A0'],
  night: ['#0E1A33', '#1D3A6B'],
} as const;

export type GradientName = keyof typeof brand;

/** Status colours shared by every screen: green on time or early, orange up to 15 min late, red beyond. */
export const statusColor = {
  light: { onTime: '#08755A', early: '#08755A', slight: '#9A4A00', late: '#C0182D', cancelled: '#C0182D', unknown: '#626B80', air: '#005FEA' },
  dark: { onTime: '#3EE0AE', early: '#3EE0AE', slight: '#FFB547', late: '#FF6B7A', cancelled: '#FF6B7A', unknown: '#93A0B5', air: '#7FA8FF' },
} as const satisfies Record<Scheme, Record<string, string>>;

export const gradient = (name: GradientName, angleDeg = 135) => `linear-gradient(${angleDeg}deg, ${brand[name][0]}, ${brand[name][1]})`;

/** A stable, cheerful accent per route (same pair of airports → same colour), for list stripes. */
const ROUTE_HUES = ['#FF9A3C', '#FF5F6D', '#18C8E8', '#3A7BFF', '#2ED3A0', '#B7EB34', '#FFC53D', '#C2477F'];
export function routeColor(from: string, to: string): string {
  const key = [from, to].sort().join('');
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return ROUTE_HUES[h % ROUTE_HUES.length]!;
}
