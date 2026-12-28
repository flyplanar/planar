import type { SFSymbol } from 'expo-symbols';
import { Pressable, StyleSheet, View, type ViewProps } from 'react-native';
import { AppText, Card, PrimaryButton } from '@/components/ui';
import { palette, radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { InflightGlyph } from './glyph';

export type PanelStatusTone = 'live' | 'estimated' | 'simulation' | 'waiting';

export interface PanelValue {
  key: string;
  label: string;
  value: string;
  unit?: string;
  /** Secondary line under the value (e.g. height above the terrain). */
  detail?: string;
}

export interface PanelNotice {
  key: string;
  tone: 'warning' | 'danger' | 'muted';
  text: string;
}

export interface PanelAction {
  label: string;
  onPress: () => void;
  testID?: string;
  hint?: string;
  disabled?: boolean;
}

const STATUS_SYMBOL: Record<PanelStatusTone, SFSymbol> = {
  live: 'location.fill',
  estimated: 'scope',
  simulation: 'play.circle.fill',
  waiting: 'antenna.radiowaves.left.and.right',
};

const NOTICE_SYMBOL: Record<PanelNotice['tone'], { name: SFSymbol; fallback: string }> = {
  warning: { name: 'exclamationmark.triangle.fill', fallback: '!' },
  danger: { name: 'xmark.octagon.fill', fallback: '!' },
  muted: { name: 'lightbulb', fallback: 'i' },
};

/** Light tint of a #RRGGBB colour, for tinted buttons and capsules. */
function tint(hex: string, alpha = '26'): string {
  return /^#[0-9a-f]{6}$/i.test(hex) ? `${hex}${alpha}` : hex;
}

/**
 * Bottom card of the in-flight tab: one status line (position source and route), the values that are
 * known right now, short notices, and the tracking actions. Over the instruments it always uses the
 * dark palette so it sits with the black display.
 */
export function StatusPanel({
  dark,
  status,
  route,
  speedup,
  values,
  notices,
  tracking,
  primary,
  secondary,
  onLayout,
}: {
  dark: boolean;
  status: { tone: PanelStatusTone; label: string; testID?: string };
  route: string;
  speedup: { label: string; a11yLabel: string; onPress: () => void } | null;
  values: readonly PanelValue[];
  notices: readonly PanelNotice[];
  /** Tracking in progress: the primary action stops it and is shown as a destructive tinted button. */
  tracking: boolean;
  primary: PanelAction;
  secondary: PanelAction | null;
  onLayout?: ViewProps['onLayout'];
}) {
  const theme = useTheme();
  const c = dark ? palette.dark : theme.colors;
  const statusColor =
    status.tone === 'live' ? c.success : status.tone === 'waiting' ? c.textMuted : c.estimated;
  const noticeColor = { warning: c.warning, danger: c.danger, muted: c.textMuted } as const;

  return (
    <Card
      onLayout={onLayout}
      style={[styles.card, dark ? { backgroundColor: c.surface, borderColor: c.border } : null]}
    >
      <View style={styles.statusRow}>
        <View testID={status.testID} style={styles.status} accessible accessibilityLabel={status.label}>
          <InflightGlyph name={STATUS_SYMBOL[status.tone]} fallback="●" size={14} color={statusColor} />
          <AppText
            variant="caption"
            numberOfLines={1}
            style={[styles.statusText, { color: statusColor }]}
          >
            {status.label}
          </AppText>
        </View>
        <AppText variant="callout" numberOfLines={1} style={[styles.route, { color: c.text }]}>
          {route}
        </AppText>
        {speedup ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={speedup.a11yLabel}
            onPress={speedup.onPress}
            hitSlop={10}
            style={({ pressed }) => [styles.capsule, { backgroundColor: tint(c.estimated), opacity: pressed ? 0.6 : 1 }]}
          >
            <AppText variant="caption" style={[styles.tabular, { color: c.estimated }]}>
              {speedup.label}
            </AppText>
          </Pressable>
        ) : null}
      </View>

      {values.length ? (
        <View style={styles.values}>
          {values.map((v) => (
            <View
              key={v.key}
              style={styles.value}
              accessible
              accessibilityLabel={[`${v.label}, ${v.value}${v.unit ? ` ${v.unit}` : ''}`, v.detail].filter(Boolean).join(', ')}
            >
              <AppText variant="caption" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ color: c.textMuted }}>
                {v.label}
              </AppText>
              <AppText variant="headline" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[styles.tabular, { color: c.text }]}>
                {v.value}
                {v.unit ? <AppText variant="caption" style={{ color: c.textMuted }}>{` ${v.unit}`}</AppText> : null}
              </AppText>
              {v.detail ? (
                <AppText variant="caption" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={[styles.tabular, { color: c.textMuted }]}>
                  {v.detail}
                </AppText>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}

      {notices.map((n) => (
        <View key={n.key} style={styles.notice}>
          <InflightGlyph name={NOTICE_SYMBOL[n.tone].name} fallback={NOTICE_SYMBOL[n.tone].fallback} size={13} color={noticeColor[n.tone]} />
          <AppText variant="caption" style={[styles.noticeText, { color: noticeColor[n.tone] }]}>
            {n.text}
          </AppText>
        </View>
      ))}

      <View style={styles.actions}>
        {tracking ? (
          <TintedButton
            testID={primary.testID}
            label={primary.label}
            color={c.danger}
            disabled={primary.disabled}
            onPress={primary.onPress}
            style={styles.flex}
          />
        ) : (
          <PrimaryButton
            testID={primary.testID}
            label={primary.label}
            disabled={primary.disabled}
            onPress={primary.onPress}
            style={styles.flex}
          />
        )}
        {secondary ? (
          <TintedButton
            testID={secondary.testID}
            label={secondary.label}
            hint={secondary.hint}
            color={c.accent}
            disabled={secondary.disabled}
            onPress={secondary.onPress}
          />
        ) : null}
      </View>
    </Card>
  );
}

/** Capsule button with a light tint of its colour, the system “tinted” style. */
function TintedButton({
  label,
  color,
  onPress,
  testID,
  hint,
  disabled,
  style,
}: {
  label: string;
  color: string;
  onPress: () => void;
  testID?: string;
  hint?: string;
  disabled?: boolean;
  style?: ViewProps['style'];
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityHint={hint}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tinted,
        { backgroundColor: tint(color), opacity: disabled ? 0.5 : pressed ? 0.7 : 1 },
        style,
      ]}
    >
      <AppText variant="headline" numberOfLines={1} style={{ color }}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.md, gap: spacing.md },
  flex: { flex: 1 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 22 },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexShrink: 1 },
  statusText: { fontWeight: '600', flexShrink: 1 },
  route: { flex: 1, textAlign: 'right', fontWeight: '600' },
  capsule: { borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 3 },
  tabular: { fontVariant: ['tabular-nums'] },
  values: { flexDirection: 'row', gap: spacing.md },
  value: { flex: 1, minWidth: 0, gap: 1 },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  noticeText: { flex: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  tinted: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
