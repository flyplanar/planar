import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SETTINGS_ICONS, SettingsButtonRow, SettingsInfoRow, SettingsList, SettingsMessageRow, SettingsProgressRow, SettingsSection, SettingsTextFieldRow } from '@/components/kit/settings-list';
import { InvitationLink } from '@/components/friends/invitation-link';
import { friendErrorKey } from '@/friends/error-text';
import { inviteFriend, pendingInvitationLink } from '@/friends/sync';
import { useFriends } from '@/friends/use-friends';
import { hapticKnock } from '@/haptics';

/** Sheet creating the link that lets one friend follow the user's flights, then showing it. `friend`: one who already has a link. */
export default function FriendInviteScreen() {
  const { t } = useTranslation();
  const { friend: friendId } = useLocalSearchParams<{ friend?: string }>();
  const friend = useFriends()?.friends.find((f) => f.id === friendId);
  const [link, setLink] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const share = friend?.share;
  useEffect(() => {
    if (!share) return;
    let active = true;
    void pendingInvitationLink(share).then((pending) => active && pending && setLink(pending), () => undefined);
    return () => {
      active = false;
    };
  }, [share]);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      setLink((await inviteFriend({ name: name.trim().slice(0, 40) })).link);
      hapticKnock();
    } catch (e) {
      setError(t(friendErrorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  if (link) return <InvitationLink link={link} name={friend?.name ?? name.trim()} />;
  if (friendId) return <SettingsList><SettingsProgressRow /></SettingsList>;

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
