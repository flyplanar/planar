import { router, Stack } from 'expo-router';
import { Platform, Pressable, StyleSheet } from 'react-native';
import { AppText } from '@/components/ui';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

/** Leave a sheet. Opened from a deep link (planar://add) there is no presenter to dismiss to. */
export function closeSheet() {
  if (router.canDismiss()) router.dismiss();
  else if (router.canGoBack()) router.back();
  else router.replace('/');
}

type Confirm = { label: string; onPress: () => void; disabled?: boolean; testID?: string };

/**
 * Header actions of a modal sheet: cancel on the left, an optional confirm action on the right.
 * Native bar button items on iOS; on Android, where toolbar buttons only take icons, text buttons.
 */
export function SheetHeaderActions({ cancelLabel, onCancel = closeSheet, confirm }: { cancelLabel: string; onCancel?: () => void; confirm?: Confirm }) {
  const { colors } = useTheme();

  if (Platform.OS === 'ios') {
    return (
      <>
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button accessibilityLabel={cancelLabel} onPress={onCancel}>
            {cancelLabel}
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
        {confirm ? (
          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Button
              accessibilityLabel={confirm.label}
              variant="done"
              tintColor={colors.accent}
              disabled={confirm.disabled}
              onPress={confirm.onPress}
            >
              {confirm.label}
            </Stack.Toolbar.Button>
          </Stack.Toolbar>
        ) : null}
      </>
    );
  }

  return (
    <Stack.Screen
      options={{
        headerLeft: () => <HeaderTextButton label={cancelLabel} color={colors.accent} onPress={onCancel} />,
        headerRight: confirm
          ? () => (
              <HeaderTextButton
                label={confirm.label}
                color={colors.accent}
                onPress={confirm.onPress}
                disabled={confirm.disabled}
                testID={confirm.testID}
                bold
              />
            )
          : undefined,
      }}
    />
  );
}

function HeaderTextButton({
  label,
  color,
  onPress,
  disabled,
  testID,
  bold,
}: {
  label: string;
  color: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
  bold?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.headerButton, { opacity: disabled ? 0.4 : pressed ? 0.6 : 1 }]}
    >
      <AppText variant={bold ? 'headline' : 'body'} style={{ color }}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  headerButton: { minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: spacing.xs },
});
