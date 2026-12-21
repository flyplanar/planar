import { gradient, type GradientName } from '@/theme/brand';

/**
 * Readable ink for each brand gradient: deep tones on the bright ones (sunset, meadow, lagoon),
 * white on the deep ones (dusk, night).
 */
export const inkOn: Record<GradientName, { text: string; soft: string; chip: string }> = {
  sunset: { text: '#3A0D06', soft: 'rgba(58,13,6,0.72)', chip: 'rgba(255,255,255,0.45)' },
  meadow: { text: '#06301F', soft: 'rgba(6,48,31,0.72)', chip: 'rgba(255,255,255,0.45)' },
  lagoon: { text: '#04203F', soft: 'rgba(4,32,63,0.75)', chip: 'rgba(255,255,255,0.45)' },
  dusk: { text: '#FFFFFF', soft: 'rgba(255,255,255,0.85)', chip: 'rgba(255,255,255,0.22)' },
  night: { text: '#FFFFFF', soft: 'rgba(255,255,255,0.78)', chip: 'rgba(255,255,255,0.14)' },
};

/** Native CSS gradient background (React Native `backgroundImage`). */
export const gradientBg = (name: GradientName, angleDeg?: number) => ({ backgroundImage: gradient(name, angleDeg) });

export const tabular = { fontVariant: ['tabular-nums'] } as const;
