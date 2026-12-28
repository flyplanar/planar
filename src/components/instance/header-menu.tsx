import { MenuView } from '@expo/ui/community/menu';
import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { LogbookSymbol } from '@/components/kit/logbook-symbol';
import { useTheme } from '@/theme/use-theme';
import type { InstanceHeaderMenuProps } from './header-menu.types';

/** Header menu of a connected instance (Material dropdown). */
export function InstanceHeaderMenu({ backup, onOpenWeb, onDisconnect }: InstanceHeaderMenuProps) {
  const { t } = useTranslation();
  const { scheme, colors } = useTheme();
  return (
    <Stack.Screen
      options={{
        headerRight: () => (
          <MenuView
            colorScheme={scheme}
            actions={[
              ...(backup
                ? [
                    { id: 'backup', title: t('instance.backUp'), attributes: { disabled: backup.busy } },
                    { id: 'restore', title: t('instance.restore'), attributes: { disabled: backup.busy } },
                    { id: 'automatic', title: t('instance.automatic'), state: backup.automatic ? ('on' as const) : ('off' as const) },
                  ]
                : []),
              { id: 'web', title: t('instance.openWeb') },
              { id: 'disconnect', title: t('settings.instanceDisconnect'), attributes: { destructive: true } },
            ]}
            onPressAction={({ nativeEvent }) => {
              if (nativeEvent.event === 'disconnect') onDisconnect();
              else if (nativeEvent.event === 'web') onOpenWeb();
              else if (nativeEvent.event === 'backup') backup?.onBackUp();
              else if (nativeEvent.event === 'restore') backup?.onRestore();
              else backup?.onAutomaticChange(!backup.automatic);
            }}
          >
            <View accessible accessibilityRole="button" accessibilityLabel={t('instance.menu')} style={styles.button}>
              <LogbookSymbol icon={{ ios: 'ellipsis', android: 'more_vert' }} size={22} color={colors.accent} />
            </View>
          </MenuView>
        ),
      }}
    />
  );
}

const styles = StyleSheet.create({ button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' } });
