import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  SETTINGS_ICONS,
  SettingsButtonRow,
  SettingsInfoRow,
  SettingsList,
  SettingsMessageRow,
  SettingsNavRow,
  SettingsSection,
  SettingsTextFieldRow,
} from '@/components/kit/settings-list';
import { DEFAULT_RELAY_URL, relayOrigin } from '@/friends/protocol';
import { isRelay } from '@/friends/relay';
import { useFriends } from '@/friends/use-friends';
import { useSettings } from '@/settings/store';

const nameOf = (relay: string) => relay.replace(/^https:\/\//, '');

/** Sharing with friends: what leaves the phone, and the relay it goes through. */
export default function SharingScreen() {
  const { t } = useTranslation();
  const relayUrl = useSettings((s) => s.relayUrl);
  const setRelayUrl = useSettings((s) => s.setRelayUrl);
  const [address, setAddress] = useState(nameOf(relayUrl ?? DEFAULT_RELAY_URL));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'warning'; text: string } | null>(null);
  const friends = useFriends()?.friends.length ?? 0;
  const origin = relayOrigin(address, __DEV__);
  const changed = origin !== (relayUrl ?? DEFAULT_RELAY_URL);

  const save = async () => {
    if (!origin) return setMessage({ tone: 'warning', text: t('friends.relayInvalid') });
    setBusy(true);
    setMessage(null);
    const found = await isRelay(origin).catch(() => null);
    setBusy(false);
    if (!found) return setMessage({ tone: 'warning', text: t(found === null ? 'friends.relayUnreachable' : 'friends.relayNotOne') });
    setRelayUrl(origin === DEFAULT_RELAY_URL ? null : origin);
    setAddress(nameOf(origin));
    setMessage({ tone: 'success', text: t('friends.relaySaved') });
  };

  const reset = () => {
    setRelayUrl(null);
    setAddress(nameOf(DEFAULT_RELAY_URL));
    setMessage(null);
  };

  return (
    <SettingsList>
      <SettingsSection>
        <SettingsNavRow
          title={t('friends.title')}
          icon={SETTINGS_ICONS.friends}
          value={friends ? String(friends) : undefined}
          onPress={() => router.push('/friends/list', { withAnchor: true })}
        />
      </SettingsSection>
      <SettingsSection>
        <SettingsInfoRow icon={SETTINGS_ICONS.status} title={t('friends.sharedTitle')} body={t('friends.sharedBody')} />
        <SettingsInfoRow icon={SETTINGS_ICONS.privacy} title={t('friends.neverTitle')} body={t('friends.neverBody')} />
      </SettingsSection>
      <SettingsSection title={t('friends.relay')} footer={t('friends.relayHint')}>
        <SettingsTextFieldRow
          label={t('friends.relayAddress')}
          value={address}
          onChange={(value) => {
            setAddress(value);
            setMessage(null);
          }}
          placeholder={nameOf(DEFAULT_RELAY_URL)}
          keyboard="url"
        />
        <SettingsButtonRow label={t('friends.relaySave')} busyLabel={busy ? t('friends.relayChecking') : null} disabled={!changed} onPress={() => void save()} />
        {relayUrl ? <SettingsButtonRow label={t('friends.relayDefault')} disabled={busy} onPress={reset} /> : null}
        {message ? <SettingsMessageRow tone={message.tone} text={message.text} /> : null}
      </SettingsSection>
    </SettingsList>
  );
}
