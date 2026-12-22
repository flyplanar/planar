import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SettingsButtonRow, SettingsList, SettingsMessageRow, SettingsSection, SettingsTextFieldRow } from '@/components/kit/settings-list';
import { hapticKnock } from '@/haptics';
import { savePlanarInstanceCredentials, testPlanarInstance } from '@/providers/instance';
import { useSettings } from '@/settings/store';

/** Sheet asking for the address and token of the user's own Planar server. */
export default function InstanceConnectScreen() {
  const { t } = useTranslation();
  const { setStatusProvider } = useSettings();
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      const outcome = await testPlanarInstance(url, token);
      if (outcome !== 'ok') {
        setError(t(outcome === 'auth' ? 'settings.instanceAuth' : 'settings.instanceUnavailable'));
        return;
      }
      await savePlanarInstanceCredentials(url, token);
      setStatusProvider('instance');
      hapticKnock();
      router.back();
    } catch (e) {
      setError(t('settings.instanceSaveError', { message: e instanceof Error ? e.message : String(e) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsList>
      <SettingsSection footer={t('settings.instanceHint')}>
        <SettingsTextFieldRow
          label={t('settings.instanceUrl')}
          value={url}
          onChange={setUrl}
          placeholder={t('settings.instanceUrlPlaceholder')}
          keyboard="url"
        />
        <SettingsTextFieldRow
          label={t('settings.instanceToken')}
          value={token}
          onChange={setToken}
          placeholder={t('settings.instanceTokenPlaceholder')}
          secure
        />
      </SettingsSection>
      <SettingsSection>
        <SettingsButtonRow
          label={t('settings.instanceConnect')}
          busyLabel={busy ? t('settings.statusChecking') : null}
          disabled={!url.trim() || !token.trim()}
          onPress={() => void connect()}
        />
        {error ? <SettingsMessageRow tone="warning" text={error} /> : null}
      </SettingsSection>
    </SettingsList>
  );
}
