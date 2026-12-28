import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { InstanceHeaderMenuProps } from './header-menu.types';

/** Native header menu of a connected instance. */
export function InstanceHeaderMenu({ backup, onOpenWeb, onDisconnect }: InstanceHeaderMenuProps) {
  const { t } = useTranslation();
  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Menu icon="ellipsis" accessibilityLabel={t('instance.menu')}>
        <Stack.Toolbar.MenuAction icon="arrow.up.circle" hidden={!backup} disabled={backup?.busy} onPress={backup?.onBackUp}>
          {t('instance.backUp')}
        </Stack.Toolbar.MenuAction>
        <Stack.Toolbar.MenuAction icon="arrow.down.circle" hidden={!backup} disabled={backup?.busy} onPress={backup?.onRestore}>
          {t('instance.restore')}
        </Stack.Toolbar.MenuAction>
        <Stack.Toolbar.MenuAction hidden={!backup} isOn={!!backup?.automatic} onPress={() => backup?.onAutomaticChange(!backup.automatic)}>
          {t('instance.automatic')}
        </Stack.Toolbar.MenuAction>
        <Stack.Toolbar.MenuAction icon="safari" onPress={onOpenWeb}>
          {t('instance.openWeb')}
        </Stack.Toolbar.MenuAction>
        <Stack.Toolbar.MenuAction icon="rectangle.portrait.and.arrow.right" destructive onPress={onDisconnect}>
          {t('settings.instanceDisconnect')}
        </Stack.Toolbar.MenuAction>
      </Stack.Toolbar.Menu>
    </Stack.Toolbar>
  );
}
