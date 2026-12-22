import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SETTINGS_ICONS, SettingsList, SettingsNavRow, SettingsSection } from '@/components/kit/settings-list';
import { importFlightsWithAlert } from '@/logbook/import-flights-alert';

export default function ImportScreen() {
  const { t } = useTranslation();
  return (
    <SettingsList>
      <SettingsSection footer={t('settings.importHint')}>
        <SettingsNavRow title={t('settings.importFlighty')} icon={SETTINGS_ICONS.flighty} onPress={() => router.push('/settings/import-flighty')} />
        <SettingsNavRow title={t('settings.importAirtrail')} icon={SETTINGS_ICONS.airtrail} onPress={() => router.push('/settings/import-airtrail')} />
        <SettingsNavRow title={t('settings.importOther')} icon={SETTINGS_ICONS.importFile} onPress={() => void importFlightsWithAlert(t)} />
      </SettingsSection>
    </SettingsList>
  );
}
