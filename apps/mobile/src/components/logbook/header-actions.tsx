import { MenuView } from '@expo/ui/community/menu';
import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { LogbookSymbol, logbookIcons, type LogbookIcon } from '@/components/kit/logbook-symbol';
import { useTheme } from '@/theme/use-theme';
import type { LogbookHeaderActionsProps } from './header-actions.types';

function HeaderMenuButton({ icon, label, disabled }: { icon: LogbookIcon; label: string; disabled?: boolean }) {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={[styles.button, disabled && styles.disabled]}
    >
      <LogbookSymbol icon={icon} size={22} color={colors.accent} />
    </View>
  );
}

/** Header menus (Material dropdowns): share the recap, import a track or a flight diary. */
export function LogbookHeaderActions({ canShare, onShareText, onShareImage, onImportTrack, onImportFlights }: LogbookHeaderActionsProps) {
  const { t } = useTranslation();
  const { scheme } = useTheme();
  return (
    <Stack.Screen
      options={{
        headerRight: () => (
          <View style={styles.row}>
            <MenuView
              colorScheme={scheme}
              actions={[
                { id: 'text', title: t('logbook.shareRecap'), attributes: { disabled: !canShare } },
                { id: 'image', title: t('logbook.shareRecapImage'), attributes: { disabled: !canShare } },
              ]}
              onPressAction={({ nativeEvent }) => (nativeEvent.event === 'image' ? onShareImage() : onShareText())}
            >
              <HeaderMenuButton icon={logbookIcons.share} label={t('logbook.shareRecap')} disabled={!canShare} />
            </MenuView>
            <MenuView
              colorScheme={scheme}
              actions={[
                { id: 'track', title: t('logbook.importTrack') },
                { id: 'flights', title: t('logbook.importFlights') },
              ]}
              onPressAction={({ nativeEvent }) => (nativeEvent.event === 'flights' ? onImportFlights() : onImportTrack())}
            >
              <HeaderMenuButton icon={{ ios: 'plus', android: 'add' }} label={t('logbook.import')} />
            </MenuView>
          </View>
        ),
      }}
    />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.4 },
});
