/**
 * Inset grouped building blocks of the flight sheet: a section (header, rounded group, footer)
 * and the rows inside it, in the style of a native iOS settings-like list.
 */
import type { SFSymbol, SymbolType } from 'expo-symbols';
import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { Glyph } from '@/components/flight/glyph';
import { AppText, Card } from '@/components/ui';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

/** Width reserved for a row's leading symbol, so labels line up whether or not a row has one. */
export const ROW_ICON = 24;
/** Separator inset of rows that carry a leading symbol. */
export const ROW_INSET = spacing.lg + ROW_ICON + spacing.md;

export type RowIcon = { ios: SFSymbol; fallback: string; color?: string; type?: SymbolType };

/**
 * Header, rounded group and optional footer. Falsy children are skipped and hairline separators
 * are drawn between the remaining ones, inset like native lists.
 */
export function SheetSection({
  title,
  footer,
  inset = ROW_INSET,
  accessory,
  children,
  style,
}: {
  title?: string;
  footer?: ReactNode;
  /** Left inset of the separators; 0 for full-width ones. */
  inset?: number;
  /** Small trailing element of the header, such as a spinner. */
  accessory?: ReactNode;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View style={[styles.section, style]}>
      {title ? (
        <View style={styles.header}>
          <AppText variant="caption" muted accessibilityRole="header" style={[styles.headerText, styles.flex]}>
            {title}
          </AppText>
          {accessory}
        </View>
      ) : null}
      {rows.length ? (
        <Card style={styles.group}>
          {rows.map((row, i) => (
            <Fragment key={row.key ?? i}>
              {i > 0 ? <View style={[styles.separator, { marginLeft: inset, backgroundColor: colors.border }]} /> : null}
              {row}
            </Fragment>
          ))}
        </Card>
      ) : null}
      {footer ? (
        typeof footer === 'string' ? (
          <AppText variant="caption" muted style={styles.footer}>
            {footer}
          </AppText>
        ) : (
          <View style={styles.footer}>{footer}</View>
        )
      ) : null}
    </View>
  );
}

/**
 * One list row: optional leading symbol, a label with an optional subtitle, and a trailing value,
 * spinner or chevron. Pressable when it has an onPress; "accent" and "destructive" tones colour
 * the label like a native button row.
 */
export function SheetRow({
  icon,
  label,
  subtitle,
  value,
  tone = 'default',
  busy,
  chevron,
  disabled,
  onPress,
  accessibilityLabel,
  accessibilityRole,
  accessibilityHint,
  toggle,
  accessory,
  children,
}: {
  icon?: RowIcon;
  label: string;
  subtitle?: string | null;
  value?: string | null;
  tone?: 'default' | 'accent' | 'destructive';
  busy?: boolean;
  chevron?: boolean;
  disabled?: boolean;
  onPress?: PressableProps['onPress'];
  accessibilityLabel?: string;
  accessibilityRole?: PressableProps['accessibilityRole'];
  accessibilityHint?: string;
  /** Trailing switch, for a row that turns something on or off. */
  toggle?: { value: boolean; onChange: (value: boolean) => void };
  /** Trailing control. */
  accessory?: ReactNode;
  /** Extra content below the label (a progress bar, a raw report…). */
  children?: ReactNode;
}) {
  const { colors } = useTheme();
  const labelColor = tone === 'destructive' ? colors.danger : tone === 'accent' ? colors.accent : colors.text;
  const iconColor = icon?.color ?? (tone === 'default' ? colors.textMuted : labelColor);
  const a11y = accessibilityLabel ?? [label, value, subtitle].filter(Boolean).join(', ');

  const content = (
    <>
      {icon ? (
        <View style={styles.icon}>
          <Glyph ios={icon.ios} fallback={icon.fallback} size={20} color={iconColor} weight="regular" type={icon.type} />
        </View>
      ) : null}
      <View style={styles.body}>
        <View style={styles.line}>
          <View style={styles.flex}>
            <AppText style={{ color: labelColor }}>{label}</AppText>
            {subtitle ? (
              <AppText variant="callout" muted>
                {subtitle}
              </AppText>
            ) : null}
          </View>
          {value ? (
            <AppText muted style={styles.value}>
              {value}
            </AppText>
          ) : null}
          {busy ? <ActivityIndicator size="small" /> : null}
          {toggle ? <Switch value={toggle.value} onValueChange={toggle.onChange} accessibilityLabel={a11y} /> : null}
          {accessory}
          {chevron ? <Glyph ios="chevron.right" fallback="›" size={13} color={colors.textMuted} /> : null}
        </View>
        {children}
      </View>
    </>
  );

  if (!onPress) {
    return (
      <View style={styles.row} accessible={!toggle} accessibilityLabel={toggle ? undefined : a11y}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole={accessibilityRole ?? 'button'}
      accessibilityLabel={a11y}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.surfaceMuted : 'transparent', opacity: disabled ? 0.45 : 1 }]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, minHeight: 20 },
  headerText: { textTransform: 'uppercase', letterSpacing: 0.4, fontWeight: '400' },
  flex: { flex: 1 },
  group: { padding: 0, overflow: 'hidden', borderCurve: 'continuous' },
  separator: { height: StyleSheet.hairlineWidth },
  footer: { paddingHorizontal: spacing.lg, gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: 11, minHeight: 44 },
  icon: { width: ROW_ICON, minHeight: 22, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, minWidth: 0, gap: spacing.sm },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  value: { flexShrink: 1, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
