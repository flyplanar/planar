import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { LogbookHeaderActionsProps } from './header-actions.types';

/** Native header menus: share the recap, import a track or a flight diary. */
export function LogbookHeaderActions({ canShare, onShareText, onShareImage, onImportTrack, onImportFlights }: LogbookHeaderActionsProps) {
  const { t } = useTranslation();
  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Menu icon="square.and.arrow.up" accessibilityLabel={t('logbook.shareRecap')} disabled={!canShare}>
        <Stack.Toolbar.MenuAction icon="text.alignleft" onPress={onShareText}>
          {t('logbook.shareRecap')}
        </Stack.Toolbar.MenuAction>
        <Stack.Toolbar.MenuAction icon="photo" onPress={onShareImage}>
          {t('logbook.shareRecapImage')}
        </Stack.Toolbar.MenuAction>
      </Stack.Toolbar.Menu>
      <Stack.Toolbar.Menu icon="plus" accessibilityLabel={t('logbook.import')}>
        <Stack.Toolbar.MenuAction icon="point.bottomleft.forward.to.point.topright.scurvepath" onPress={onImportTrack}>
          {t('logbook.importTrack')}
        </Stack.Toolbar.MenuAction>
        <Stack.Toolbar.MenuAction icon="doc.text" onPress={onImportFlights}>
          {t('logbook.importFlights')}
        </Stack.Toolbar.MenuAction>
      </Stack.Toolbar.Menu>
    </Stack.Toolbar>
  );
}
