/**
 * Design tokens. Content screens use these; native chrome (tabs, headers, @expo/ui forms)
 * keeps the platform look and colors.
 */
import { Platform } from 'react-native';

export const palette = {
  light: {
    background: '#F5F7FA',
    surface: '#FFFFFF',
    surfaceMuted: '#EBEFF5',
    text: '#0B1220',
    textMuted: '#5B6577',
    border: '#D9DFE8',
    accent: '#1E6FFF',
    accentText: '#FFFFFF',
    success: '#13865C',
    warning: '#B45F06',
    danger: '#C62D3A',
    estimated: '#8A5CF6',
  },
  dark: {
    background: '#070B14',
    surface: '#101826',
    surfaceMuted: '#182234',
    text: '#EEF2F8',
    textMuted: '#93A0B5',
    border: '#24304A',
    accent: '#5B9BFF',
    accentText: '#04122B',
    success: '#3DD598',
    warning: '#FFB547',
    danger: '#FF6B76',
    estimated: '#B69CFF',
  },
} as const;

export type Scheme = keyof typeof palette;
export type Colors = { [K in keyof (typeof palette)['light']]: string };

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 20, pill: 999 } as const;

/** Type scale. Sizes are a baseline: RN text still follows the OS font scale. */
export const type = {
  display: { fontSize: 34, lineHeight: 40, fontWeight: '700' },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '600' },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 17, lineHeight: 22, fontWeight: '400' },
  callout: { fontSize: 15, lineHeight: 20, fontWeight: '400' },
  caption: { fontSize: 13, lineHeight: 16, fontWeight: '500' },
  /** Large instrument readouts on the in-flight screen. */
  readout: {
    fontSize: 28,
    lineHeight: 32,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
  },
} as const;
