import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SETTINGS_ICONS, SettingsButtonRow, SettingsInfoRow, SettingsList, SettingsMessageRow, SettingsSection, SettingsTextFieldRow } from '@/components/kit/settings-list';
import { friendErrorKey } from '@/friends/error-text';
import { sendInvitation } from '@/friends/share-link';
import { inviteFriend } from '@/friends/sync';
import { hapticKnock } from '@/haptics';

/** Sheet creating the link that lets one friend follow the user's flights. */
export default function FriendInviteScreen() {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const { link } = await inviteFriend({ name: name.trim().slice(0, 40) });
      hapticKnock();
      setBusy(false);
      await sendInvitation(link, t);
      router.back();
    } catch (e) {
      setError(t(friendErrorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsList>
      <SettingsSection footer={t('friends.nameHint')}>
        <SettingsTextFieldRow label={t('friends.name')} value={name} onChange={setName} placeholder={t('friends.namePlaceholder')} keyboard="name" />
      </SettingsSection>
      <SettingsSection footer={t('friends.linkHint')}>
        <SettingsButtonRow label={t('friends.createLink')} busyLabel={busy ? t('friends.creating') : null} disabled={!name.trim()} onPress={() => void create()} />
        {error ? <SettingsMessageRow tone="warning" text={error} /> : null}
      </SettingsSection>
      <SettingsSection>
        <SettingsInfoRow icon={SETTINGS_ICONS.status} title={t('friends.sharedTitle')} body={t('friends.sharedBody')} />
        <SettingsInfoRow icon={SETTINGS_ICONS.privacy} title={t('friends.neverTitle')} body={t('friends.neverBody')} />
      </SettingsSection>
    </SettingsList>
  );
}
