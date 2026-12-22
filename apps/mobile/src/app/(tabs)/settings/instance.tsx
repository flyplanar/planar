import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';
import {
  SettingsButtonRow,
  SettingsIntro,
  SettingsList,
  SettingsMessageRow,
  SettingsSection,
  SettingsTextFieldRow,
  SettingsValueRow,
} from '@/components/kit/settings-list';
import { leaveStatusProvider } from '@/providers/flight-status';
import { clearPlanarInstanceCredentials, getPlanarInstanceCredentials, savePlanarInstanceCredentials, testPlanarInstance } from '@/providers/instance';
import { useSettings } from '@/settings/store';

/** Connection to the user's own Planar server. */
export default function InstanceScreen() {
  const { t } = useTranslation();
  const { setStatusProvider } = useSettings();
  const [connectedTo, setConnectedTo] = useState<string | null>(null);
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void getPlanarInstanceCredentials()
        .catch(() => null)
        .then((credentials) => {
          if (active) setConnectedTo(credentials?.url ?? null);
        });
      return () => {
        active = false;
      };
    }, []),
  );

  const failed = (e: unknown) =>
    setResult({ ok: false, text: t('settings.instanceSaveError', { message: e instanceof Error ? e.message : String(e) }) });

  const connect = async () => {
    setBusy(true);
    setResult(null);
    try {
      const outcome = await testPlanarInstance(url, token);
      if (outcome !== 'ok') {
        setResult({ ok: false, text: t(outcome === 'auth' ? 'settings.instanceAuth' : 'settings.instanceUnavailable') });
        return;
      }
      await savePlanarInstanceCredentials(url, token);
      setStatusProvider('instance');
      setConnectedTo((await getPlanarInstanceCredentials())?.url ?? url.trim());
      setToken('');
      setResult({ ok: true, text: t('settings.instanceConfigured') });
    } catch (e) {
      failed(e);
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    try {
      await clearPlanarInstanceCredentials();
      await leaveStatusProvider('instance');
      setUrl(connectedTo ?? '');
      setConnectedTo(null);
      setResult(null);
    } catch (e) {
      failed(e);
    }
  };

  const confirmDisconnect = () =>
    Alert.alert(t('settings.instanceDisconnect'), t('settings.instanceDisconnectBody'), [
      { text: t('settings.cancel'), style: 'cancel' },
      { text: t('settings.instanceDisconnect'), style: 'destructive', onPress: () => void disconnect() },
    ]);

  const message = result ? <SettingsMessageRow tone={result.ok ? 'success' : 'warning'} text={result.text} /> : null;

  return (
    <SettingsList>
      <SettingsIntro text={t('settings.instanceIntro')} />
      {connectedTo ? (
        <SettingsSection footer={t('settings.statusUsage')}>
          <SettingsValueRow label={t('settings.instanceConnected')} value={connectedTo.replace(/^https:\/\//, '')} />
          {message}
          <SettingsButtonRow label={t('settings.instanceDisconnect')} destructive onPress={confirmDisconnect} />
        </SettingsSection>
      ) : (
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
          <SettingsButtonRow
            label={t('settings.instanceConnect')}
            busyLabel={busy ? t('settings.statusChecking') : null}
            disabled={!url.trim() || !token.trim()}
            onPress={() => void connect()}
          />
          {message}
        </SettingsSection>
      )}
    </SettingsList>
  );
}
