import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  SETTINGS_ICONS,
  SettingsButtonRow,
  SettingsChoiceRow,
  SettingsInfoRow,
  SettingsList,
  SettingsMessageRow,
  SettingsSection,
  SettingsTextFieldRow,
} from '@/components/kit/settings-list';
import { useFriendsActivity } from '@/friends/activity';
import { friendErrorKey } from '@/friends/error-text';
import { DEFAULT_RELAY_URL, parseInvitation } from '@/friends/protocol';
import { followFriend } from '@/friends/sync';
import { useFriends } from '@/friends/use-friends';
import { hapticKnock } from '@/haptics';

const NEW = 'new';

/** Sheet for an invitation, opened by its link or pasted. The relay hears nothing before "Follow". */
export default function FriendFollowScreen() {
  const { t } = useTranslation();
  const { friend: asked } = useLocalSearchParams<{ friend?: string }>();
  const opened = useFriendsActivity((s) => s.invitation);
  const [pasted, setPasted] = useState('');
  const [name, setName] = useState('');
  const [choice, setChoice] = useState<string>(asked ?? NEW);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const others = (useFriends()?.friends ?? []).filter((f) => !f.follow);
  // Its secrets have no reason to stay in memory once the sheet is closed.
  useEffect(() => () => useFriendsActivity.setState({ invitation: null }), []);

  const text = opened ?? pasted;
  const invitation = parseInvitation(text, __DEV__);
  const target = others.some((f) => f.id === choice) ? choice : NEW;
  const relayName = invitation && invitation.relay !== DEFAULT_RELAY_URL ? invitation.relay.replace(/^https?:\/\//, '') : null;

  const follow = async () => {
    if (!invitation) return;
    setBusy(true);
    setError(null);
    try {
      const id = await followFriend(invitation, target === NEW ? { name: name.trim().slice(0, 40) } : { id: target });
      hapticKnock();
      router.back();
      router.push({ pathname: '/friends/[id]', params: { id } });
    } catch (e) {
      setError(t(friendErrorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsList>
      {opened && invitation ? (
        <SettingsSection>
          <SettingsInfoRow icon={SETTINGS_ICONS.friends} title={t('friends.invitationTitle')} body={t('friends.invitationBody')} />
        </SettingsSection>
      ) : (
        <SettingsSection footer={t('friends.pasteHint')}>
          <SettingsTextFieldRow
            label={t('friends.link')}
            value={pasted}
            onChange={(value) => {
              useFriendsActivity.setState({ invitation: null });
              setPasted(value);
            }}
            placeholder={t('friends.linkPlaceholder')}
            keyboard="url"
          />
          {text.trim() && !invitation ? <SettingsMessageRow tone="warning" text={t('friends.error.link')} /> : null}
        </SettingsSection>
      )}
      {relayName ? (
        <SettingsSection>
          <SettingsMessageRow tone="warning" text={t('friends.otherRelay', { relay: relayName })} />
        </SettingsSection>
      ) : null}
      <SettingsSection footer={target === NEW ? t('friends.nameHint') : undefined}>
        {others.length ? (
          <SettingsChoiceRow
            label={t('friends.from')}
            options={[{ value: NEW, label: t('friends.newFriend') }, ...others.map((f) => ({ value: f.id, label: f.name }))]}
            value={target}
            onChange={setChoice}
          />
        ) : null}
        {target === NEW ? (
          <SettingsTextFieldRow label={t('friends.name')} value={name} onChange={setName} placeholder={t('friends.namePlaceholder')} keyboard="name" />
        ) : null}
      </SettingsSection>
      <SettingsSection footer={t('friends.followHint')}>
        <SettingsButtonRow
          label={t('friends.follow')}
          busyLabel={busy ? t('friends.joining') : null}
          disabled={!invitation || (target === NEW && !name.trim())}
          onPress={() => void follow()}
        />
        {error ? <SettingsMessageRow tone="warning" text={error} /> : null}
      </SettingsSection>
    </SettingsList>
  );
}
