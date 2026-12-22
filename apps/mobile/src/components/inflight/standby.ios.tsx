import { Button, ContentUnavailableView, Host, VStack } from '@expo/ui/swift-ui';
import { buttonStyle, controlSize, disabled } from '@expo/ui/swift-ui/modifiers';
import type { SFSymbol } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';
import { TabBarAnchor } from '@/components/tab-bar-anchor';
import { useTheme } from '@/theme/use-theme';
import type { InflightStandbyProps } from './standby.types';

/** Nothing tracked yet: the system "content unavailable" view, with the next flight when there is one. */
export function InflightStandby({ title, description, systemImage, primary, secondary }: InflightStandbyProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      <TabBarAnchor />
      <Host matchContents={{ vertical: true }} seedColor={colors.accent} style={styles.host}>
        <ContentUnavailableView
          title={title}
          systemImage={systemImage as SFSymbol}
          description={description}
          actions={
            <VStack spacing={10}>
              <Button
                testID={primary.testID}
                label={primary.label}
                systemImage={primary.systemImage as SFSymbol}
                onPress={primary.onPress}
                modifiers={[buttonStyle('borderedProminent'), controlSize('large'), disabled(!!primary.disabled)]}
              />
              {secondary.map((action) => (
                <Button
                  key={action.label}
                  testID={action.testID}
                  label={action.label}
                  systemImage={action.systemImage as SFSymbol}
                  onPress={action.onPress}
                  modifiers={[buttonStyle('bordered'), controlSize('large'), disabled(!!action.disabled)]}
                />
              ))}
            </VStack>
          }
        />
      </Host>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'center' },
  host: { width: '100%' },
});
