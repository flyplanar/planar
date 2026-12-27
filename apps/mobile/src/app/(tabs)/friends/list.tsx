import { router } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { friendColor } from '@/components/friends/avatar';
import { SETTINGS_ICONS, SettingsList, SettingsMessageRow, SettingsNavRow, SettingsSection } from '@/components/kit/settings-list';
import { useFriendsActivity } from '@/friends/activity';
import type { Friend } from '@/friends/store';
import { refreshFriends } from '@/friends/sync';
import { useFriends } from '@/friends/use-friends';

function stateKey({ ended_at, share, follow }: Friend) {
  if (ended_at !== null) return 'friends.state.ended' as const;
  if (share?.state === 'lost') return 'friends.state.lost' as const;
  if (follow) return share?.state === 'joined' ? ('friends.state.both' as const) : ('friends.state.following' as const);
  if (share?.state === 'joined') return 'friends.state.sharing' as const;
  if (share?.state === 'invited') return 'friends.state.invited' as const;
  if (share?.state === 'expired') return 'friends.state.expired' as const;
  return 'friends.state.none' as const;
}

/** Everyone flights are shared with, in one direction or both. */
export default function FriendsListScreen() {
  const { t } = useTranslation();
  const data = useFriends();
  const offline = useFriendsActivity((s) => s.offline);
  useEffect(() => void refreshFriends(), []);

  return (
    <SettingsList>
      {data?.closings ? (
        <SettingsSection>
          <SettingsMessageRow tone="warning" text={t('friends.closingPending')} />
        </SettingsSection>
      ) : offline && data?.friends.length ? (
        <SettingsSection>
          <SettingsMessageRow tone="warning" text={t('friends.offline')} />
        </SettingsSection>
      ) : null}
      {data?.friends.length ? (
        <SettingsSection>
          {data.friends.map((friend) => (
            <SettingsNavRow
              key={friend.id}
              title={friend.name}
              icon={{ name: 'person.fill', fallback: '●', color: friendColor(friend.id) }}
              value={t(stateKey(friend))}
              onPress={() =>
                friend.follow
                  ? router.push({ pathname: '/friends/[id]', params: { id: friend.id } })
                  : router.push({ pathname: '/friends/settings', params: { id: friend.id } })
              }
            />
          ))}
        </SettingsSection>
      ) : null}
      <SettingsSection footer={t('friends.intro')}>
        <SettingsNavRow title={t('friends.shareMine')} icon={SETTINGS_ICONS.share} onPress={() => router.push('/friends/invite')} />
        <SettingsNavRow title={t('friends.gotLink')} icon={SETTINGS_ICONS.link} onPress={() => router.push('/friends/follow')} />
      </SettingsSection>
    </SettingsList>
  );
}
