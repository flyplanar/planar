import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SettingsButtonRow, SettingsList, SettingsMessageRow, SettingsSection, SettingsTextFieldRow } from '@/components/kit/settings-list';
import { startBackup } from '@/components/instance/use-backup';
import { hapticKnock } from '@/haptics';
import { getPlanarInstanceCredentials } from '@/providers/instance';
import { connectErrorKey, connectWithBrowser, connectWithToken } from '@/providers/instance-connect';

/** Sheet linking this phone to the user's own Planar server, through the browser or with a token. */
export default function InstanceConnectScreen() {
  const { t } = useTranslation();
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [withToken, setWithToken] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reconnecting: the address is already known.
  useEffect(() => {
    let active = true;
    void getPlanarInstanceCredentials()
      .then((saved) => active && saved && setUrl((typed) => typed || saved.url))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      if (withToken) await connectWithToken(url, token);
      else if ((await connectWithBrowser(url)) === 'cancelled') return;
      hapticKnock();
      router.back();
      void startBackup(t);
    } catch (e) {
      setError(t(connectErrorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsList>
      <SettingsSection footer={t(withToken ? 'instance.tokenHint' : 'instance.connectHint')}>
        <SettingsTextFieldRow
          label={t('settings.instanceUrl')}
          value={url}
          onChange={setUrl}
          placeholder={t('settings.instanceUrlPlaceholder')}
          keyboard="url"
        />
        {withToken ? (
          <SettingsTextFieldRow
            label={t('settings.instanceToken')}
            value={token}
            onChange={setToken}
            placeholder={t('settings.instanceTokenPlaceholder')}
            secure
          />
        ) : null}
      </SettingsSection>
      <SettingsSection>
        <SettingsButtonRow
          label={t('settings.instanceConnect')}
          busyLabel={busy ? t('instance.state.connecting') : null}
          disabled={!url.trim() || (withToken && !token.trim())}
          onPress={() => void connect()}
        />
        {error ? <SettingsMessageRow tone="warning" text={error} /> : null}
      </SettingsSection>
      {withToken ? null : (
        <SettingsSection>
          <SettingsButtonRow label={t('instance.useToken')} disabled={busy} onPress={() => setWithToken(true)} />
        </SettingsSection>
      )}
    </SettingsList>
  );
}
