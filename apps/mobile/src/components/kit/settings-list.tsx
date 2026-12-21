// Android and fallback: grouped settings built from React Native views. iOS: settings-list.ios.tsx.
import { SegmentedControl } from '@expo/ui/community/segmented-control';
import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { Glyph } from '@/components/flights/glyph';
import { useTabBarClearance } from '@/components/tab-clearance';
import { AppText } from '@/components/ui';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import type {
  SettingsButtonRowProps,
  SettingsChoiceRowProps,
  SettingsDeletableRowProps,
  SettingsIcon,
  SettingsInfoRowProps,
  SettingsIntroProps,
  SettingsLinkRowProps,
  SettingsListProps,
  SettingsMessageRowProps,
  SettingsNavRowProps,
  SettingsProgressRowProps,
  SettingsSectionProps,
  SettingsSegmentedRowProps,
  SettingsTextFieldRowProps,
  SettingsToggleRowProps,
  SettingsValueRowProps,
} from './settings-list.types';

export * from './settings-list.types';

const ROW_MIN_HEIGHT = 48;

function IconTile({ icon }: { icon: SettingsIcon }) {
  return (
    <View style={[styles.tile, { backgroundColor: icon.color }]}>
      <Glyph ios={icon.name} fallback={icon.fallback} size={16} color="#FFFFFF" />
    </View>
  );
}

/** Row frame with the pressed highlight of a list cell. */
function Row({
  children,
  onPress,
  disabled,
  style,
  accessibilityRole,
  accessibilityLabel,
  accessibilityValue,
}: {
  children: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  style?: object;
  accessibilityRole?: 'button' | 'link';
  accessibilityLabel?: string;
  accessibilityValue?: { text: string };
}) {
  const { colors } = useTheme();
  if (!onPress) return <View style={[styles.row, style]}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={accessibilityRole ?? 'button'}
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={accessibilityValue}
      accessibilityState={{ disabled: !!disabled }}
      android_ripple={{ color: colors.surfaceMuted }}
      style={({ pressed }) => [styles.row, style, pressed && { backgroundColor: colors.surfaceMuted }, disabled && styles.disabled]}
    >
      {children}
    </Pressable>
  );
}

export function SettingsList({ children }: SettingsListProps) {
  const { colors } = useTheme();
  const clearance = useTabBarClearance();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.list, clearance]}
    >
      {children}
    </ScrollView>
  );
}

export function SettingsSection({ title, footer, children }: SettingsSectionProps) {
  const { colors } = useTheme();
  const items = Children.toArray(children).filter(isValidElement);
  return (
    <View style={styles.section}>
      {title ? (
        <AppText variant="caption" muted accessibilityRole="header" style={styles.header}>
          {title.toLocaleUpperCase()}
        </AppText>
      ) : null}
      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        {items.map((child, i) => (
          <Fragment key={child.key ?? i}>
            {i > 0 ? <View style={[styles.separator, { backgroundColor: colors.border }]} /> : null}
            {child}
          </Fragment>
        ))}
      </View>
      {footer ? (
        <AppText variant="caption" muted style={styles.footer}>
          {footer}
        </AppText>
      ) : null}
    </View>
  );
}

export function SettingsIntro({ text }: SettingsIntroProps) {
  return (
    <AppText variant="callout" muted style={styles.intro}>
      {text}
    </AppText>
  );
}

export function SettingsNavRow({ title, icon, value, onPress }: SettingsNavRowProps) {
  const { colors } = useTheme();
  return (
    <Row onPress={onPress} accessibilityLabel={title} accessibilityValue={value ? { text: value } : undefined}>
      {icon ? <IconTile icon={icon} /> : null}
      <AppText style={styles.grow}>{title}</AppText>
      {value ? <AppText muted>{value}</AppText> : null}
      <Glyph ios="chevron.right" fallback="›" size={14} color={colors.textMuted} />
    </Row>
  );
}

export function SettingsLinkRow({ title, lines, accessibilityLabel, disabled, onPress }: SettingsLinkRowProps) {
  const { colors } = useTheme();
  return (
    <Row onPress={onPress} disabled={disabled} accessibilityRole="link" accessibilityLabel={accessibilityLabel ?? title}>
      <View style={[styles.grow, styles.stack]}>
        <AppText>{title}</AppText>
        {lines?.map((line, i) => (
          <AppText key={i} variant="caption" muted>
            {line}
          </AppText>
        ))}
      </View>
      <Glyph ios="arrow.up.right" fallback="↗" size={14} color={colors.textMuted} />
    </Row>
  );
}

export function SettingsValueRow({ label, value }: SettingsValueRowProps) {
  return (
    <Row>
      <AppText style={styles.grow}>{label}</AppText>
      <AppText muted>{value}</AppText>
    </Row>
  );
}

export function SettingsToggleRow({ label, value, onChange }: SettingsToggleRowProps) {
  return (
    <Row>
      <AppText style={styles.grow}>{label}</AppText>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} />
    </Row>
  );
}

export function SettingsSegmentedRow<T extends string>({ label, options, value, onChange }: SettingsSegmentedRowProps<T>) {
  const { scheme } = useTheme();
  return (
    <View style={styles.block}>
      <AppText>{label}</AppText>
      <SegmentedControl
        values={options.map((o) => o.label)}
        selectedIndex={Math.max(0, options.findIndex((o) => o.value === value))}
        onChange={(e) => {
          const next = options[e.nativeEvent.selectedSegmentIndex];
          if (next) onChange(next.value);
        }}
        appearance={scheme}
        accessibilityLabel={label}
      />
    </View>
  );
}

/** Inline list of options with a checkmark on the selected one. */
export function SettingsChoiceRow<T extends string>({ label, options, value, onChange, disabled }: SettingsChoiceRowProps<T>) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}>
      <AppText variant="caption" muted style={styles.choiceLabel}>
        {label}
      </AppText>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityLabel={o.label}
            accessibilityState={{ selected, disabled: !!disabled }}
            disabled={disabled}
            onPress={() => onChange(o.value)}
            android_ripple={{ color: colors.surfaceMuted }}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceMuted }, disabled && styles.disabled]}
          >
            <AppText style={styles.grow}>{o.label}</AppText>
            {selected ? <Glyph ios="checkmark" fallback="✓" size={16} color={colors.accent} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function SettingsTextFieldRow({ label, value, onChange, placeholder, secure, keyboard }: SettingsTextFieldRowProps) {
  const { colors } = useTheme();
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={colors.textMuted}
      autoCapitalize="none"
      autoCorrect={false}
      secureTextEntry={secure}
      textContentType={secure ? 'none' : keyboard === 'url' ? 'URL' : undefined}
      keyboardType={keyboard === 'url' ? 'url' : 'default'}
      accessibilityLabel={label}
      style={[styles.row, styles.input, { color: colors.text }]}
    />
  );
}

export function SettingsButtonRow({ label, onPress, destructive, disabled, busyLabel }: SettingsButtonRowProps) {
  const { colors } = useTheme();
  if (busyLabel) {
    return (
      <View style={styles.row} accessibilityRole="progressbar" accessibilityLabel={busyLabel} accessibilityLiveRegion="polite">
        <ActivityIndicator color={colors.textMuted} />
        <AppText muted>{busyLabel}</AppText>
      </View>
    );
  }
  return (
    <Row onPress={onPress} disabled={disabled} accessibilityLabel={label}>
      <AppText style={{ color: destructive ? colors.danger : colors.accent }}>{label}</AppText>
    </Row>
  );
}

export function SettingsMessageRow({ text, tone }: SettingsMessageRowProps) {
  const { colors } = useTheme();
  const color = tone === 'success' ? colors.success : colors.warning;
  return (
    <View style={styles.row} accessibilityLiveRegion="polite">
      <Glyph ios={tone === 'success' ? 'checkmark.circle.fill' : 'exclamationmark.triangle.fill'} fallback={tone === 'success' ? '✓' : '!'} size={16} color={color} />
      <AppText variant="callout" style={[styles.grow, { color }]}>
        {text}
      </AppText>
    </View>
  );
}

export function SettingsProgressRow({ label }: SettingsProgressRowProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, !label && styles.center]} accessibilityRole="progressbar" accessibilityLabel={label}>
      <ActivityIndicator color={colors.textMuted} />
      {label ? <AppText muted>{label}</AppText> : null}
    </View>
  );
}

export function SettingsDeletableRow({ title, subtitle, value, deleteLabel, onDelete }: SettingsDeletableRowProps) {
  const { colors } = useTheme();
  return (
    <Row>
      <View style={[styles.grow, styles.stack]}>
        <AppText>{title}</AppText>
        {subtitle ? (
          <AppText variant="caption" muted>
            {value ? `${value} · ${subtitle}` : subtitle}
          </AppText>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${deleteLabel}, ${title}`}
        onPress={onDelete}
        hitSlop={8}
        style={styles.inlineButton}
      >
        <AppText style={{ color: colors.danger }}>{deleteLabel}</AppText>
      </Pressable>
    </Row>
  );
}

export function SettingsInfoRow({ icon, title, body }: SettingsInfoRowProps) {
  return (
    <View style={[styles.row, styles.top]} accessible>
      <IconTile icon={icon} />
      <View style={[styles.grow, styles.stack]}>
        <AppText variant="headline">{title}</AppText>
        <AppText variant="callout" muted>
          {body}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  section: { marginTop: spacing.xl },
  header: { fontWeight: '400', marginHorizontal: spacing.lg, marginBottom: spacing.sm - 2 },
  card: { borderRadius: radius.md, borderCurve: 'continuous', overflow: 'hidden' },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: spacing.lg },
  footer: { fontWeight: '400', marginHorizontal: spacing.lg, marginTop: spacing.sm - 2 },
  intro: { marginHorizontal: spacing.lg, marginTop: spacing.md },
  row: {
    minHeight: ROW_MIN_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
  },
  top: { alignItems: 'flex-start' },
  center: { justifyContent: 'center' },
  block: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  choiceLabel: { fontWeight: '400', paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  grow: { flex: 1 },
  stack: { gap: 2 },
  input: { fontSize: 17 },
  inlineButton: { minHeight: 44, justifyContent: 'center' },
  tile: { width: 29, height: 29, borderRadius: 7, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.4 },
});
