import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Linking } from 'react-native';
import { SETTINGS_ICONS, SettingsList, SettingsNavRow, SettingsSection } from '@/components/kit/settings-list';
import { getPlanarInstanceCredentials } from '@/providers/instance';

const SUPPORT_EMAIL = 'app@metrixmedia.fr';

/** Settings home: categories only, every setting lives in its own category screen. */
export default function SettingsScreen() {
  const { t } = useTranslation();
  const [instanceConnected, setInstanceConnected] = useState(false);
  useFocusEffect(
    useCallback(() => {
      void getPlanarInstanceCredentials()
        .catch(() => null)
        .then((credentials) => setInstanceConnected(credentials !== null));
    }, []),
  );
  const version = Constants.expoConfig?.version;

  const contactSupport = () => {
    const subject = encodeURIComponent(`Planar ${version ?? ''}`.trim());
    // Without a mail account, show the address so it can be used elsewhere.
    Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${subject}`).catch(() =>
      Alert.alert(t('settings.supportTitle'), t('settings.supportAddress', { email: SUPPORT_EMAIL })),
    );
  };

  return (
    <SettingsList>
      <SettingsSection footer={t('settings.instanceSummary')}>
        <SettingsNavRow
          title={t('settings.instanceNavTitle')}
          icon={SETTINGS_ICONS.instance}
          value={instanceConnected ? t('settings.instanceConnected') : undefined}
          onPress={() => router.push('/settings/instance')}
        />
      </SettingsSection>

      <SettingsSection footer={t('friends.settingsSummary')}>
        <SettingsNavRow title={t('friends.settingsTitle')} icon={SETTINGS_ICONS.friends} onPress={() => router.push('/settings/sharing')} />
      </SettingsSection>

      <SettingsSection>
        <SettingsNavRow title={t('settings.display')} icon={SETTINGS_ICONS.display} onPress={() => router.push('/settings/display')} />
        <SettingsNavRow title={t('notifications.title')} icon={SETTINGS_ICONS.notifications} onPress={() => router.push('/settings/notifications')} />
        <SettingsNavRow title={t('stats.settingsTitle')} icon={SETTINGS_ICONS.stats} onPress={() => router.push('/settings/stats')} />
        <SettingsNavRow title={t('settings.tracking')} icon={SETTINGS_ICONS.location} onPress={() => router.push('/settings/tracking')} />
        <SettingsNavRow title={t('settings.status')} icon={SETTINGS_ICONS.status} onPress={() => router.push('/settings/status')} />
        <SettingsNavRow title={t('settings.packs')} icon={SETTINGS_ICONS.maps} onPress={() => router.push('/settings/packs')} />
      </SettingsSection>

      <SettingsSection>
        <SettingsNavRow title={t('settings.importTitle')} icon={SETTINGS_ICONS.importFile} onPress={() => router.push('/settings/import')} />
        <SettingsNavRow title={t('settings.myDataTitle')} icon={SETTINGS_ICONS.storage} onPress={() => router.push('/settings/data')} />
        <SettingsNavRow title={t('settings.privacyTitle')} icon={SETTINGS_ICONS.privacy} onPress={() => router.push('/settings/privacy')} />
      </SettingsSection>

      <SettingsSection>
        <SettingsNavRow title={t('settings.supportTitle')} icon={SETTINGS_ICONS.support} onPress={contactSupport} />
        <SettingsNavRow title={t('settings.about')} icon={SETTINGS_ICONS.about} value={version} onPress={() => router.push('/settings/about')} />
      </SettingsSection>
    </SettingsList>
  );
}
