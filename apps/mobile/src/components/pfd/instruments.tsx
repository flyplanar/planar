/**
 * Primary-flight-display style instruments, drawn with plain views (no SVG or Skia, so no new
 * native module) and animated by Reanimated between the ~1 Hz GNSS fixes.
 */
import { useEffect } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

export const PFD = {
  bg: '#000000',
  sky: '#1C6BC4',
  ground: '#7A4B24',
  white: '#FFFFFF',
  grey: '#3B414D',
  yellow: '#FFD21F',
  green: '#30E07D',
  cyan: '#45DCEB',
  magenta: '#FF5ADB',
  amber: '#FFB21F',
  red: '#FF4040',
} as const;

const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });
const EASE_MS = 900;

/** A shared value that eases toward `target` at each new fix. */
function useEased(target: number): SharedValue<number> {
  const v = useSharedValue(target);
  useEffect(() => {
    v.set(withTiming(target, { duration: EASE_MS }));
  }, [target, v]);
  return v;
}

/** A heading that eases the short way round (359 → 361, not 359 → 1); kept unwrapped. */
function useEasedHeading(target: number): SharedValue<number> {
  const v = useSharedValue(target);
  useEffect(() => {
    const current = v.get();
    const d = ((((target - current) % 360) + 540) % 360) - 180;
    v.set(withTiming(current + d, { duration: EASE_MS }));
  }, [target, v]);
  return v;
}

export function Flag({ label }: { label: string }) {
  return (
    <View style={styles.flag}>
      <Text style={[styles.mono, { color: PFD.red, fontSize: 18, fontWeight: '700' }]}>{label}</Text>
    </View>
  );
}

// ─── Attitude ────────────────────────────────────────────────────────────────

const LADDER = [-20, -15, -10, -5, 5, 10, 15, 20];
const BANK_TICKS = [-45, -30, -20, -10, 10, 20, 30, 45];

export function AttitudeIndicator({
  width,
  height,
  pitchDeg,
  bankDeg,
  valid,
  flagLabel,
}: {
  width: number;
  height: number;
  pitchDeg: number;
  bankDeg: number;
  valid: boolean;
  flagLabel: string;
}) {
  const pxPerDeg = height / 64; // ±32° visible: the 20° rungs stay clear of the bank scale
  const pitch = useEased(valid ? pitchDeg : 0);
  const bank = useEased(valid ? bankDeg : 0);
  const big = Math.ceil(Math.hypot(width, height)) * 2;

  const world = useAnimatedStyle(() => ({
    transform: [{ rotate: `${-bank.get()}deg` }, { translateY: pitch.get() * pxPerDeg }],
  }));
  const pointer = useAnimatedStyle(() => ({ transform: [{ rotate: `${-bank.get()}deg` }] }));
  const r = Math.min(width, height) / 2 - 8;

  return (
    <View style={[styles.attitude, { width, height }]}>
      <Animated.View style={[{ position: 'absolute', width: big, height: big, left: (width - big) / 2, top: (height - big) / 2 }, world]}>
        <View style={{ flex: 1, backgroundColor: PFD.sky }} />
        <View style={{ flex: 1, backgroundColor: PFD.ground }} />
        <View style={[styles.horizon, { top: big / 2 - 1 }]} />
        {LADDER.map((deg) => {
          const w = deg % 10 === 0 ? width * 0.36 : width * 0.18;
          return (
            <View key={deg} style={[styles.rung, { top: big / 2 - deg * pxPerDeg - 1, left: (big - w) / 2, width: w }]}>
              {deg % 10 === 0 ? (
                <>
                  <Text style={[styles.mono, styles.rungLabel, { right: w + 6 }]}>{Math.abs(deg)}</Text>
                  <Text style={[styles.mono, styles.rungLabel, { left: w + 6 }]}>{Math.abs(deg)}</Text>
                </>
              ) : null}
            </View>
          );
        })}
      </Animated.View>

      {/* Bank scale (fixed) and sky pointer (turns with the horizon). */}
      {BANK_TICKS.map((deg) => (
        <View key={deg} style={[StyleSheet.absoluteFill, { transform: [{ rotate: `${deg}deg` }] }]} pointerEvents="none">
          <View
            style={{
              position: 'absolute',
              left: width / 2 - 1,
              top: height / 2 - r,
              width: 2,
              height: Math.abs(deg) % 30 === 0 || Math.abs(deg) === 45 ? 14 : 8,
              backgroundColor: PFD.white,
            }}
          />
        </View>
      ))}
      <View style={[styles.triangleDown, { left: width / 2 - 8, top: height / 2 - r - 12 }]} />
      <Animated.View style={[StyleSheet.absoluteFill, pointer]} pointerEvents="none">
        <View style={[styles.triangleUp, { left: width / 2 - 8, top: height / 2 - r + 2 }]} />
      </Animated.View>

      {/* Aircraft symbol (fixed): two wing bars and a centre square. */}
      <View style={[styles.wing, { left: width / 2 - width * 0.34, top: height / 2 - 3, width: width * 0.22 }]} />
      <View style={[styles.wing, { left: width / 2 + width * 0.12, top: height / 2 - 3, width: width * 0.22 }]} />
      <View style={[styles.centre, { left: width / 2 - 5, top: height / 2 - 5 }]} />

      {valid ? null : <Flag label={flagLabel} />}
    </View>
  );
}

// ─── Vertical tapes ──────────────────────────────────────────────────────────

export function Tape({
  width,
  height,
  value,
  step,
  labelEvery,
  pxPerUnit,
  side,
  valid,
  flagLabel,
  caption,
  min = -Infinity,
}: {
  width: number;
  height: number;
  value: number;
  step: number;
  labelEvery: number;
  pxPerUnit: number;
  side: 'left' | 'right';
  valid: boolean;
  flagLabel: string;
  caption: string;
  min?: number;
}) {
  const v = useEased(valid ? value : 0);
  const base = Math.round((valid ? value : 0) / step) * step;
  const span = Math.ceil(height / 2 / pxPerUnit / step + 2);
  const ticks: number[] = [];
  for (let i = -span; i <= span; i++) {
    const tick = base + i * step;
    if (tick >= min) ticks.push(tick);
  }
  const strip = useAnimatedStyle(() => ({ transform: [{ translateY: (v.get() - base) * pxPerUnit }] }));
  const tickSide = side === 'left' ? { right: 0 } : { left: 0 };
  const labelSide = side === 'left' ? { right: 14, textAlign: 'right' as const } : { left: 14, textAlign: 'left' as const };

  return (
    <View style={[styles.tape, { width, height }]}>
      <Animated.View style={[StyleSheet.absoluteFill, strip]}>
        {ticks.map((tick) => {
          const y = height / 2 - (tick - base) * pxPerUnit;
          const labelled = tick % labelEvery === 0;
          return (
            <View key={tick} style={{ position: 'absolute', top: y, left: 0, right: 0 }}>
              <View style={[styles.tick, tickSide, { width: labelled ? 10 : 6 }]} />
              {labelled ? <Text style={[styles.mono, styles.tapeLabel, labelSide]}>{tick}</Text> : null}
            </View>
          );
        })}
      </Animated.View>
      <View style={[styles.readoutBox, { left: 2, right: 2, top: height / 2 - 16 }]}>
        <Text style={[styles.mono, styles.readout]} numberOfLines={1} adjustsFontSizeToFit>
          {valid ? Math.round(value) : '—'}
        </Text>
      </View>
      <Text style={[styles.mono, styles.caption, side === 'left' ? { left: 4 } : { right: 4 }]}>{caption}</Text>
      {valid ? null : <Flag label={flagLabel} />}
    </View>
  );
}

/** Vertical speed: a needle from the centre, scaled ±`full` (non-linear beyond half). */
export function VerticalSpeed({ height, value, full, valid, label, unit }: { height: number; value: number; full: number; valid: boolean; label: string; unit: string }) {
  const half = height / 2 - 10;
  const scaled = (x: number) => {
    const a = Math.min(Math.abs(x) / full, 1);
    return Math.sign(x) * half * (a < 0.33 ? a * 1.5 : 0.5 + (a - 0.33) * 0.746);
  };
  const y = useEased(valid ? scaled(value) : 0);
  const needle = useAnimatedStyle(() => {
    const h = Math.abs(y.get());
    return { height: Math.max(h, 2), top: y.get() >= 0 ? height / 2 - h : height / 2 };
  });
  const showNumber = valid && Math.abs(value) >= full * 0.05;
  return (
    <View style={[styles.vsi, { height }]}>
      {[1, -1].map((s) => [0.33, 1].map((f) => <View key={`${s}${f}`} style={[styles.vsiMark, { top: height / 2 - s * half * (f === 1 ? 1 : 0.5) }]} />))}
      <View style={[styles.vsiMark, { top: height / 2, width: 12 }]} />
      <Animated.View style={[styles.vsiNeedle, needle]} />
      <Text style={[styles.mono, styles.vsiUnit]} numberOfLines={1} adjustsFontSizeToFit>{unit}</Text>
      {showNumber ? (
        <Text style={[styles.mono, styles.vsiNumber, value > 0 ? { top: 12 } : { bottom: 2 }]} numberOfLines={1} adjustsFontSizeToFit>
          {label}
        </Text>
      ) : null}
    </View>
  );
}

// ─── Heading tape ────────────────────────────────────────────────────────────

export function HeadingTape({ width, value, valid, caption }: { width: number; value: number; valid: boolean; caption: string }) {
  const pxPerDeg = width / 70; // ±35° visible
  const h = useEasedHeading(valid ? value : 0);
  const base = Math.round((valid ? value : 0) / 5) * 5;
  const ticks: number[] = [];
  for (let d = base - 45; d <= base + 45; d += 5) ticks.push(d);
  // The eased heading is unwrapped, the tick base is not: compare them modulo 360.
  const strip = useAnimatedStyle(() => {
    const d = ((((h.get() - base) % 360) + 540) % 360) - 180;
    return { transform: [{ translateX: -d * pxPerDeg }] };
  });
  const norm = (d: number) => ((d % 360) + 360) % 360;
  return (
    <View style={[styles.heading, { width }]}>
      <Animated.View style={[StyleSheet.absoluteFill, strip]}>
        {ticks.map((d) => {
          const x = width / 2 + (d - base) * pxPerDeg;
          const labelled = norm(d) % 10 === 0;
          return (
            <View key={d} style={{ position: 'absolute', left: x - 1, top: 0, alignItems: 'center' }}>
              <View style={{ width: 2, height: labelled ? 12 : 7, backgroundColor: PFD.white }} />
              {labelled ? (
                <Text style={[styles.mono, styles.headingLabel]}>{norm(d) === 0 ? '36' : String(norm(d) / 10).padStart(2, '0')}</Text>
              ) : null}
            </View>
          );
        })}
      </Animated.View>
      <View style={[styles.headingIndex, { left: width / 2 - 1 }]} />
      <View style={[styles.headingBox, { left: width / 2 - 34 }]}>
        <Text style={[styles.mono, { color: PFD.green, fontSize: 15, fontWeight: '700' }]}>
          {valid ? String(Math.round(norm(value)) % 360).padStart(3, '0') : '---'}
        </Text>
      </View>
      <Text style={[styles.mono, styles.caption, { left: 4, bottom: 2 }]}>{caption}</Text>
    </View>
  );
}

// ─── Mode strip ──────────────────────────────────────────────────────────────

export function ModeStrip({ cells }: { cells: { text: string; color?: string; boxed?: boolean }[] }) {
  return (
    <View style={styles.fma}>
      {cells.map((c, i) => (
        <View key={i} style={[styles.fmaCell, i > 0 ? styles.fmaDivider : null]}>
          <Text
            style={[styles.mono, styles.fmaText, { color: c.color ?? PFD.green }, c.boxed ? styles.fmaBoxed : null]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {c.text}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  mono: { fontFamily: MONO, fontVariant: ['tabular-nums'] },
  flag: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' },
  attitude: { overflow: 'hidden', borderRadius: 14, backgroundColor: PFD.bg },
  horizon: { position: 'absolute', left: 0, right: 0, height: 2, backgroundColor: PFD.white },
  rung: { position: 'absolute', height: 2, backgroundColor: PFD.white },
  rungLabel: { position: 'absolute', top: -8, color: PFD.white, fontSize: 12 },
  triangleDown: {
    position: 'absolute',
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderTopWidth: 11,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: PFD.yellow,
  },
  triangleUp: {
    position: 'absolute',
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderBottomWidth: 11,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: PFD.yellow,
  },
  wing: { position: 'absolute', height: 6, backgroundColor: PFD.bg, borderWidth: 2, borderColor: PFD.yellow },
  centre: { position: 'absolute', width: 10, height: 10, backgroundColor: PFD.bg, borderWidth: 2, borderColor: PFD.yellow },
  tape: { overflow: 'hidden', backgroundColor: PFD.grey, borderRadius: 4 },
  tick: { position: 'absolute', height: 2, backgroundColor: PFD.white, top: -1 },
  tapeLabel: { position: 'absolute', top: -9, color: PFD.white, fontSize: 14, width: 60 },
  readoutBox: {
    position: 'absolute',
    height: 32,
    paddingHorizontal: 2,
    justifyContent: 'center',
    backgroundColor: PFD.bg,
    borderWidth: 2,
    borderColor: PFD.yellow,
  },
  readout: { color: PFD.green, fontSize: 20, fontWeight: '700', textAlign: 'center' },
  caption: { position: 'absolute', top: 2, color: PFD.cyan, fontSize: 11 },
  vsi: { width: 38, backgroundColor: PFD.grey, borderRadius: 4, overflow: 'hidden' },
  vsiMark: { position: 'absolute', left: 0, width: 8, height: 2, backgroundColor: PFD.white },
  vsiNeedle: { position: 'absolute', left: 13, width: 4, backgroundColor: PFD.green },
  vsiUnit: { position: 'absolute', top: 2, left: 0, right: 0, color: PFD.cyan, fontSize: 8, textAlign: 'center' },
  vsiNumber: { position: 'absolute', left: 0, right: 0, color: PFD.green, fontSize: 10, textAlign: 'center' },
  heading: { height: 52, overflow: 'hidden', backgroundColor: PFD.grey, borderRadius: 4 },
  headingLabel: { color: PFD.white, fontSize: 13, marginTop: 2 },
  headingIndex: { position: 'absolute', top: 0, width: 3, height: 22, backgroundColor: PFD.yellow },
  headingBox: {
    position: 'absolute',
    bottom: 2,
    width: 68,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PFD.bg,
    borderWidth: 1,
    borderColor: PFD.white,
  },
  fma: { flexDirection: 'row', height: 40, backgroundColor: PFD.bg, borderWidth: 1, borderColor: PFD.grey, borderRadius: 4 },
  fmaCell: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  fmaDivider: { borderLeftWidth: 1, borderLeftColor: PFD.grey },
  fmaText: { fontSize: 14, fontWeight: '700' },
  fmaBoxed: { borderWidth: 1, borderColor: PFD.white, paddingHorizontal: 4 },
});
