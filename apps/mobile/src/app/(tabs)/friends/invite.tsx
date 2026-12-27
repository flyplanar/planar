import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { InvitationLink } from '@/components/friends/invitation-link';
import { SETTINGS_ICONS, SettingsButtonRow, SettingsInfoRow, SettingsList, SettingsMessageRow, SettingsProgressRow, SettingsSection, SettingsTextFieldRow } from '@/components/kit/settings-list';
import { friendErrorKey } from '@/friends/error-text';
import { checkInvitation, inviteFriend, pendingInvitationLink } from '@/friends/sync';
import { useFriends } from '@/friends/use-friends';
import { hapticKnock } from '@/haptics';

/** While the code is on screen, the relay is asked this often whether it has been scanned. */
const CHECK_MS = 4_000;

/** Sheet creating the link that lets one friend follow the user's flights, then showing it. `friend`: one who already has a link. */
export default function FriendInviteScreen() {
  const { t } = useTranslation();
  const { friend: asked } = useLocalSearchParams<{ friend?: string }>();
  const [created, setCreated] = useState<{ friendId: string; link: string } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const friendId = asked ?? created?.friendId;
  const friend = useFriends()?.friends.find((f) => f.id === friendId);
  const share = friend?.share;
  const joined = share?.state === 'joined';
  const link = created?.link ?? pending;

  useEffect(() => {
    if (!asked || !share || joined) return;
    let active = true;
    pendingInvitationLink(share).then(
      (found) => {
        if (!active) return;
        if (found) setPending(found);
        else setError(t(share.state === 'expired' ? 'friends.mineExpired' : 'friends.error.other'));
      },
      () => active && setError(t('friends.error.other')),
    );
    return () => {
      active = false;
    };
  }, [asked, share, joined, t]);

  useEffect(() => {
    if (!share || !link || share.state !== 'invited') return;
    const timer = setInterval(() => void checkInvitation(share).catch(() => undefined), CHECK_MS);
    return () => clearInterval(timer);
  }, [share, link]);

  useEffect(() => {
    if (joined) hapticKnock();
  }, [joined]);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      setCreated(await inviteFriend({ name: name.trim().slice(0, 40) }));
      hapticKnock();
    } catch (e) {
      setError(t(friendErrorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  if (joined) {
    return (
      <SettingsList>
        <SettingsSection footer={t('friends.mineJoined', { name: friend!.name })}>
          <SettingsMessageRow tone="success" text={t('friends.scanned')} />
        </SettingsSection>
      </SettingsList>
    );
  }
  if (link) return <InvitationLink link={link} name={friend?.name ?? name.trim()} />;
  if (asked) {
    return (
      <SettingsList>
        {error ? (
          <SettingsSection>
            <SettingsMessageRow tone="warning" text={error} />
          </SettingsSection>
        ) : (
          <SettingsProgressRow />
        )}
      </SettingsList>
    );
  }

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
