import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { airlineByCode, type AirlineRow } from '@/db/airlines';
import { useSettings } from '@/settings/store';
import { useTheme } from '@/theme/use-theme';
import { Glyph } from './glyph';

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const dataUris = new Map<string, string>();

/** Convert the small bundled PNG BLOB to a data URI once per airline; no network or file cache is involved. */
function logoUri(airline: AirlineRow & { logo: Uint8Array }): string {
  let uri = dataUris.get(airline.icao);
  if (!uri) {
    uri = pngDataUri(airline.logo);
    dataUris.set(airline.icao, uri);
  }
  return uri;
}

function pngDataUri(bytes: Uint8Array): string {
  const output: string[] = [];
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const hasB = i + 1 < bytes.length;
    const hasC = i + 2 < bytes.length;
    const b = hasB ? bytes[i + 1]! : 0;
    const c = hasC ? bytes[i + 2]! : 0;
    output.push(
      BASE64[a >> 2]!,
      BASE64[((a & 3) << 4) | (b >> 4)]!,
      hasB ? BASE64[((b & 15) << 2) | (c >> 6)]! : '=',
      hasC ? BASE64[c & 63]! : '=',
    );
  }
  return `data:image/png;base64,${output.join('')}`;
}

function parseHex(color: string | null): [number, number, number] {
  const hex = color?.trim().replace(/^#/, '') ?? '';
  if (/^[\da-f]{3}$/i.test(hex)) return [...hex].map((c) => Number.parseInt(c + c, 16)) as [number, number, number];
  if (/^[\da-f]{6}$/i.test(hex)) {
    return [Number.parseInt(hex.slice(0, 2), 16), Number.parseInt(hex.slice(2, 4), 16), Number.parseInt(hex.slice(4, 6), 16)];
  }
  return [71, 85, 105];
}

function luminance([r, g, b]: [number, number, number]): number {
  const channel = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** Darken unusually bright brand colours until white code text meets WCAG AA contrast. */
function whiteTextColor(color: string | null): string {
  const rgb = parseHex(color);
  while (luminance(rgb) > 0.183) {
    rgb[0] = Math.round(rgb[0] * 0.9);
    rgb[1] = Math.round(rgb[1] * 0.9);
    rgb[2] = Math.round(rgb[2] * 0.9);
  }
  return `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** Small local airline mark, with a colour tile or the standard aircraft glyph as fallback. */
export function AirlineLogo({ code, size = 22 }: { code: string | null | undefined; size?: number }) {
  const { colors } = useTheme();
  const showLogos = useSettings((s) => s.showAirlineLogos);
  const normalized = code?.trim().toUpperCase() ?? '';
  const [state, setState] = useState<{ code: string; airline: AirlineRow | null }>({ code: '', airline: null });

  useEffect(() => {
    let active = true;
    if (!normalized) return () => { active = false; };
    void airlineByCode(normalized).then((airline) => {
      if (active) setState({ code: normalized, airline });
    }).catch(() => {
      if (active) setState({ code: normalized, airline: null });
    });
    return () => {
      active = false;
    };
  }, [normalized]);

  const airline = state.code === normalized ? state.airline : null;
  const label = airline?.name ?? normalized;
  if (showLogos && airline?.logo) {
    return (
      // A white chip keeps dark marks (Qatar's maroon, Lufthansa's navy) readable in dark mode.
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={label}
        style={[styles.tile, { width: size, height: size, borderRadius: Math.max(3, size * 0.22), backgroundColor: '#FFFFFF' }]}
      >
        <Image source={{ uri: logoUri({ ...airline, logo: airline.logo }) }} contentFit="contain" style={{ width: size * 0.8, height: size * 0.8 }} />
      </View>
    );
  }

  const tileCode = airline?.iata || airline?.icao;
  if (airline && tileCode) {
    return (
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={label}
        style={[styles.tile, { width: size, height: size, borderRadius: Math.max(3, size * 0.18), backgroundColor: whiteTextColor(airline.color) }]}
      >
        <AppText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65} style={[styles.code, { color: '#FFFFFF', fontSize: Math.max(7, size * 0.38) }]}>
          {tileCode}
        </AppText>
      </View>
    );
  }

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label || 'Airline'}
      style={[styles.tile, { width: size, height: size, borderRadius: Math.max(3, size * 0.18), backgroundColor: colors.surfaceMuted }]}
    >
      <Glyph ios="airplane" fallback="✈" size={size * 0.62} color={colors.textMuted} />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  code: { fontWeight: '700', textAlign: 'center', lineHeight: 12 },
});
