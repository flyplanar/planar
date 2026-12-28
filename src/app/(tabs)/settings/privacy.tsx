import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SETTINGS_ICONS, SettingsInfoRow, SettingsIntro, SettingsList, SettingsSection } from '@/components/kit/settings-list';

const SECTIONS = [
  { title: 'privacy.localTitle', body: 'privacy.localBody', icon: SETTINGS_ICONS.location },
  { title: 'privacy.networkTitle', body: 'privacy.networkBody', icon: SETTINGS_ICONS.network },
  { title: 'privacy.friendsTitle', body: 'privacy.friendsBody', icon: SETTINGS_ICONS.friends },
  { title: 'privacy.deviceTitle', body: 'privacy.deviceBody', icon: SETTINGS_ICONS.device },
  { title: 'privacy.retentionTitle', body: 'privacy.retentionBody', icon: SETTINGS_ICONS.storage },
  { title: 'privacy.manageTitle', body: 'privacy.manageBody', icon: SETTINGS_ICONS.storage },
] as const;

export default function PrivacyScreen() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title: t('settings.privacyTitle') }} />
      <SettingsList>
        <SettingsIntro text={t('privacy.intro')} />
        {SECTIONS.map((section) => (
          <SettingsSection key={section.title}>
            <SettingsInfoRow icon={section.icon} title={t(section.title)} body={t(section.body)} />
          </SettingsSection>
        ))}
      </SettingsList>
    </>
  );
}
