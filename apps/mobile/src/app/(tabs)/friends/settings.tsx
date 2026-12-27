import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';
import {
  SettingsButtonRow,
  SettingsList,
  SettingsMessageRow,
  SettingsProgressRow,
  SettingsSection,
  SettingsTextFieldRow,
  SettingsValueRow,
} from '@/components/kit/settings-list';
import { friendErrorKey } from '@/friends/error-text';
import { sendInvitation } from '@/friends/share-link';
import type { Friend } from '@/friends/store';
import { cannotEndShare, inviteFriend, pendingInvitationLink, removeFriend, setFriendName } from '@/friends/sync';
import { useFriends } from '@/friends/use-friends';

/** What is shared with one friend, in both directions, and how to end it. */
export default function FriendSettingsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const data = useFriends();
  const friend = data?.friends.find((f) => f.id === id);
  const missing = data !== null && !friend;
  useEffect(() => {
    if (missing && router.canGoBack()) router.back();
  }, [missing]);
  return <SettingsList>{friend ? <FriendSettings friend={friend} /> : <SettingsProgressRow />}</SettingsList>;
}

function FriendSettings({ friend }: { friend: Friend }) {
  const { t, i18n } = useTranslation();
  const [name, setName] = useState(friend.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { share, follow } = friend;
  const day = (at: number) => new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'long' }).format(new Date(at));

  const rename = (value: string) => {
    setName(value);
    const next = value.trim().slice(0, 40);
    if (next && next !== friend.name) void setFriendName(friend.id, next);
  };

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const link = (share && (await pendingInvitationLink(share))) ?? (await inviteFriend({ id: friend.id })).link;
      setBusy(false);
      await sendInvitation(link, t);
    } catch (e) {
      setError(t(friendErrorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  const confirmRemoval = async () => {
    const stuck = await cannotEndShare(friend).catch(() => share?.state === 'lost');
    Alert.alert(t('friends.removeTitle', { name: friend.name }), t(stuck ? 'friends.removeLostBody' : 'friends.removeBody', { name: friend.name }), [
      { text: t('flights.cancel'), style: 'cancel' },
      { text: t('friends.remove'), style: 'destructive', onPress: () => void removeFriend(friend).catch(() => undefined) },
    ]);
  };

  if (friend.ended_at !== null) {
    return (
      <>
        <SettingsSection>
          <SettingsMessageRow tone="warning" text={t('friends.endedBody', { name: friend.name })} />
        </SettingsSection>
        <SettingsSection>
          <SettingsButtonRow label={t('friends.removeFromList')} destructive onPress={() => void removeFriend(friend).catch(() => undefined)} />
        </SettingsSection>
      </>
    );
  }

  const mine =
    share?.state === 'joined'
      ? t('friends.mineJoined', { name: friend.name })
      : share?.state === 'invited'
        ? share.invite_expires_at
          ? t('friends.mineInvited', { date: day(share.invite_expires_at) })
          : t('friends.mineInvitedNoDate')
        : share?.state === 'expired'
          ? t('friends.mineExpired')
          : share?.state === 'lost'
            ? t('friends.mineLost', { name: friend.name })
            : t('friends.mineNone', { name: friend.name });

  return (
    <>
      <SettingsSection footer={t('friends.nameHint')}>
        <SettingsTextFieldRow label={t('friends.name')} value={name} onChange={rename} placeholder={t('friends.namePlaceholder')} keyboard="name" />
      </SettingsSection>
      <SettingsSection title={t('friends.mine')} footer={mine}>
        {share?.state === 'joined' ? (
          <SettingsValueRow label={t('friends.sharedNow')} value={t('friends.yes')} />
        ) : (
          <SettingsButtonRow
            label={t(share?.state === 'invited' ? 'friends.sendAgain' : 'friends.shareWith', { name: friend.name })}
            busyLabel={busy ? t('friends.creating') : null}
            onPress={() => void send()}
          />
        )}
        {error ? <SettingsMessageRow tone="warning" text={error} /> : null}
      </SettingsSection>
      <SettingsSection
        title={t('friends.theirs', { name: friend.name })}
        footer={follow ? t('friends.theirsFollowed', { date: day(follow.confirmed_at) }) : t('friends.theirsNone', { name: friend.name })}
      >
        {follow ? (
          <SettingsValueRow label={t('friends.followed')} value={t('friends.yes')} />
        ) : (
          <SettingsButtonRow label={t('friends.gotLink')} onPress={() => router.push({ pathname: '/friends/follow', params: { friend: friend.id } })} />
        )}
      </SettingsSection>
      <SettingsSection footer={share?.state === 'lost' ? undefined : t('friends.removeHint')}>
        <SettingsButtonRow label={t('friends.remove')} destructive onPress={() => void confirmRemoval()} />
      </SettingsSection>
    </>
  );
}
