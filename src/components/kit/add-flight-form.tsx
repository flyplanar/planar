import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle, type PressableProps } from 'react-native';
import { AppText } from '@/components/ui';
import { spacing, radius } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

/** Width of the leading slot (icon or flag) of a form row, so text lines up across rows. */
export const FORM_LEADING = 28;
/** Separator inset for rows that start with the leading slot. */
export const FORM_LEADING_INSET = spacing.lg + FORM_LEADING + spacing.md;

/** Regional-indicator flag for an ISO 3166-1 alpha-2 country code, or an empty string for other codes. */
export function countryFlag(country: string): string {
  const code = country.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '';
  return String.fromCodePoint(...[...code].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));
}

type DisplayNamesCtor = new (locales: string[], options: { type: 'region' }) => { of(code: string): string | undefined };

/** Localized country name when the runtime provides region names, else the code itself. */
export function countryName(code: string, language: string): string {
  try {
    const DisplayNames = (Intl as { DisplayNames?: DisplayNamesCtor }).DisplayNames;
    const name = DisplayNames ? new DisplayNames([language], { type: 'region' }).of(code.toUpperCase()) : undefined;
    if (name && name !== code) return name;
  } catch {
    // Unknown code or no region data: show the code.
  }
  return code;
}

/** Hairline between rows of a grouped section, inset from the leading edge like iOS lists. */
export function FormSeparator({ inset = spacing.lg }: { inset?: number }) {
  const { colors } = useTheme();
  return <View style={[styles.separator, { marginLeft: inset, backgroundColor: colors.border }]} />;
}

/**
 * Inset grouped section: an optional header, rows on a rounded surface separated by hairlines,
 * and an optional footer for hints or errors.
 */
export function FormSection({
  title,
  footer,
  footerTone = 'muted',
  separatorInset,
  children,
}: {
  title?: string;
  footer?: string | null;
  footerTone?: 'muted' | 'danger';
  separatorInset?: number;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View style={styles.section}>
      {title ? (
        <AppText variant="caption" muted accessibilityRole="header" style={styles.header}>
          {title.toLocaleUpperCase()}
        </AppText>
      ) : null}
      <View style={[styles.group, { backgroundColor: colors.surface }]}>
        {rows.map((row, i) => (
          <Fragment key={row.key ?? i}>
            {i > 0 ? <FormSeparator inset={separatorInset} /> : null}
            {row}
          </Fragment>
        ))}
      </View>
      {footer ? (
        <AppText
          variant="caption"
          accessibilityLiveRegion="polite"
          style={[styles.footer, { color: footerTone === 'danger' ? colors.danger : colors.textMuted }]}
        >
          {footer}
        </AppText>
      ) : null}
    </View>
  );
}

/** One row of a grouped section. Pressable (with the system highlight) when given an onPress. */
export function FormRow({
  children,
  onPress,
  style,
  ...rest
}: Pick<PressableProps, 'onPress' | 'disabled' | 'testID' | 'accessible' | 'accessibilityLabel' | 'accessibilityHint' | 'accessibilityState'> & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  if (!onPress) {
    const { disabled: _disabled, ...viewProps } = rest;
    return (
      <View style={[styles.row, style]} {...viewProps}>
        {children}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceMuted }, style]}
      {...rest}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm - 2 },
  header: { fontWeight: '400', marginHorizontal: spacing.lg },
  footer: { fontWeight: '400', marginHorizontal: spacing.lg },
  group: { borderRadius: radius.md, overflow: 'hidden' },
  separator: { height: StyleSheet.hairlineWidth },
  row: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
  },
});
