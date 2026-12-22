import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  SETTINGS_ICONS,
  SettingsButtonRow,
  SettingsList,
  SettingsNavRow,
  SettingsSection,
  SettingsValueRow,
} from '@/components/kit/settings-list';
import { useSettings } from '@/settings/store';

export default function AboutScreen() {
  const { t } = useTranslation();
  const { setOnboardingDone } = useSettings();
  return (
    <SettingsList>
      <SettingsSection footer={t('settings.disclaimer')}>
        <SettingsValueRow label={t('settings.version')} value={Constants.expoConfig?.version ?? '—'} />
        <SettingsButtonRow label={t('settings.replayIntro')} onPress={() => setOnboardingDone(false)} />
      </SettingsSection>
      <SettingsSection footer={t('settings.credits')}>
        <SettingsNavRow title={t('settings.creditsTitle')} icon={SETTINGS_ICONS.credits} onPress={() => router.push('/settings/credits')} />
      </SettingsSection>
    </SettingsList>
  );
}
