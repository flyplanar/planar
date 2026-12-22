import { useTranslation } from 'react-i18next';
import { SettingsList, SettingsSection, SettingsToggleRow } from '@/components/kit/settings-list';
import { useSettings } from '@/settings/store';

export default function TrackingScreen() {
  const { t } = useTranslation();
  const { adaptiveSampling, setAdaptiveSampling, recordRaw, setRecordRaw } = useSettings();
  return (
    <SettingsList>
      <SettingsSection footer={t('settings.adaptiveSamplingHint')}>
        <SettingsToggleRow label={t('settings.adaptiveSampling')} value={adaptiveSampling} onChange={setAdaptiveSampling} />
      </SettingsSection>
      <SettingsSection footer={t('settings.recordRawHint')}>
        <SettingsToggleRow label={t('settings.recordRaw')} value={recordRaw} onChange={setRecordRaw} />
      </SettingsSection>
    </SettingsList>
  );
}
