import { AERODATABOX_GATEWAYS, AERODATABOX_URL, STATUS_PROVIDER_INFO, STATUS_PROVIDERS, type AeroDataBoxGateway, type StatusProviderId } from '@planar/shared';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Linking } from 'react-native';
import {
  SettingsButtonRow,
  SettingsChoiceRow,
  SettingsIntro,
  SettingsLinkRow,
  SettingsList,
  SettingsMessageRow,
  SettingsSection,
  SettingsTextFieldRow,
  SettingsValueRow,
} from '@/components/kit/settings-list';
import { clearStatusKey, getStatusKey, setStatusKey, testStatusKey } from '@/providers/flight-status';
import { clearPlanarInstanceCredentials, getPlanarInstanceCredentials, savePlanarInstanceCredentials, testPlanarInstance } from '@/providers/instance';
import { useSettings } from '@/settings/store';

/** Where to sign up for a key, per gateway (from the AeroDataBox API specs). */
const SIGNUP: Record<AeroDataBoxGateway, string> = {
  rapidapi: 'https://rapid.aerodatabox.com/pricing',
  apimarket: 'https://apimarket.aerodatabox.com/',
  direct: AERODATABOX_URL,
};

export default function StatusSettingsScreen() {
  const { t } = useTranslation();
  const { statusProvider, setStatusProvider, statusGateway, setStatusGateway } = useSettings();
  const [provider, setProvider] = useState<StatusProviderId>(statusProvider);
  const [gateway, setGateway] = useState<AeroDataBoxGateway>(statusGateway);
  const [saved, setSaved] = useState<string | null>(null);
  const [key, setKey] = useState('');
  const [instanceUrl, setInstanceUrl] = useState('');
  const [instanceToken, setInstanceToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  // The key shown is the selected provider's; one that already has a key becomes active at once.
  useEffect(() => {
    let active = true;
    if (provider === 'instance') {
      void getPlanarInstanceCredentials()
        .then((credentials) => {
          if (!active) return;
          setInstanceUrl(credentials?.url ?? '');
          setSaved(credentials?.token ?? null);
          setInstanceToken('');
          if (credentials) setStatusProvider(provider);
        })
        .catch(() => {
          if (active) setSaved(null);
        });
      return () => {
        active = false;
      };
    }
    void getStatusKey(provider)
      .catch(() => null)
      .then((k) => {
        if (!active) return;
        setSaved(k);
        if (k) setStatusProvider(provider);
      });
    return () => {
      active = false;
    };
  }, [provider, setStatusProvider]);

  const name = STATUS_PROVIDER_INFO[provider].name;
  const instanceSaveDisabled = busy || (!instanceToken.trim() && !saved) || !instanceUrl.trim();
  const signup = provider === 'aerodatabox' ? SIGNUP[gateway] : STATUS_PROVIDER_INFO[provider].signupUrl;

  const save = async () => {
    if (provider === 'instance') {
      const token = instanceToken.trim() || saved;
      if (!token || !instanceUrl.trim()) return;
      setBusy(true);
      setResult(null);
      try {
        const outcome = await testPlanarInstance(instanceUrl, token);
        if (outcome === 'auth') {
          setResult({ ok: false, text: t('settings.instanceAuth') });
          return;
        }
        if (outcome === 'error') {
          setResult({ ok: false, text: t('settings.instanceUnavailable') });
          return;
        }
        await savePlanarInstanceCredentials(instanceUrl, token);
        setStatusProvider(provider);
        setSaved(token);
        setInstanceToken('');
        setResult({ ok: true, text: t('settings.instanceConfigured') });
      } catch (e) {
        setResult({ ok: false, text: t('settings.statusSaveError', { message: e instanceof Error ? e.message : String(e) }) });
      } finally {
        setBusy(false);
      }
      return;
    }
    const value = key.trim();
    if (!value) return;
    setBusy(true);
    setResult(null);
    try {
      const outcome = await testStatusKey(value, provider, gateway);
      if (outcome === 'auth') {
        setResult({ ok: false, text: t('settings.statusAuth') });
        return;
      }
      await setStatusKey(value, provider);
      setStatusProvider(provider);
      if (provider === 'aerodatabox') setStatusGateway(gateway);
      setSaved(value);
      setKey('');
      setResult({
        ok: outcome === 'ok',
        text: t(outcome === 'ok' ? 'settings.statusOk' : outcome === 'quota' ? 'settings.statusQuota' : 'settings.statusUnchecked'),
      });
    } catch (e) {
      setResult({
        ok: false,
        text: t('settings.statusSaveError', {
          message: e instanceof Error ? e.message : String(e),
        }),
      });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    try {
      if (provider === 'instance') await clearPlanarInstanceCredentials();
      else await clearStatusKey(provider);
      setSaved(null);
      setInstanceToken('');
      setResult(null);
      // The removed key was in use: fall back to another provider that still has one.
      if (useSettings.getState().statusProvider === provider) {
        for (const p of STATUS_PROVIDERS) {
          if (p !== provider && (await getStatusKey(p).catch(() => null))) {
            setStatusProvider(p);
            break;
          }
        }
      }
    } catch (e) {
      setResult({
        ok: false,
        text: t('settings.statusSaveError', {
          message: e instanceof Error ? e.message : String(e),
        }),
      });
    }
  };

  // Locked while a key is being checked: the check saves to the provider it started with.
  const chooseProvider = (p: StatusProviderId) => {
    if (busy) return;
    setProvider(p);
    setSaved(null);
    setKey('');
    setInstanceToken('');
    setResult(null);
  };

  // With a key already saved, a gateway change applies to it at once (it may have been the
  // wrong one); otherwise it is saved together with the next key.
  const chooseGateway = (g: AeroDataBoxGateway) => {
    if (busy) return;
    setGateway(g);
    setResult(null);
    if (saved) setStatusGateway(g);
  };

  // Removing a key cannot be undone from here (it has to be pasted again), so it is confirmed.
  const confirmRemove = () =>
    Alert.alert(t('settings.statusRemove'), name, [
      { text: t('settings.cancel'), style: 'cancel' },
      { text: t('settings.statusRemove'), style: 'destructive', onPress: () => void remove() },
    ]);

  const providerOptions = STATUS_PROVIDERS.map((p) => ({ value: p, label: STATUS_PROVIDER_INFO[p].name }));
  const gatewayOptions = AERODATABOX_GATEWAYS.map((g) => ({ value: g, label: t(`settings.statusGateways.${g}`) }));
  const savedValue = saved ? `…${saved.slice(-4)}` : null;
  const message = result ? <SettingsMessageRow tone={result.ok ? 'success' : 'warning'} text={result.text} /> : null;
  const removeRow = saved ? <SettingsButtonRow label={t('settings.statusRemove')} destructive disabled={busy} onPress={confirmRemove} /> : null;

  return (
    <SettingsList>
      <SettingsIntro text={t('settings.statusIntro')} />

      <SettingsSection title={t('settings.statusProvider')} footer={t(`settings.statusProviderHints.${provider}`)}>
        <SettingsChoiceRow label={t('settings.statusProvider')} options={providerOptions} value={provider} onChange={chooseProvider} disabled={busy} />
        {provider !== 'aerodatabox' && provider !== 'instance' ? (
          <SettingsLinkRow title={t('settings.statusSignupAt', { name })} onPress={() => void Linking.openURL(signup)} />
        ) : null}
      </SettingsSection>

      {provider === 'aerodatabox' ? (
        <SettingsSection title={t('settings.statusGateway')}>
          <SettingsChoiceRow label={t('settings.statusGateway')} options={gatewayOptions} value={gateway} onChange={chooseGateway} disabled={busy} />
          <SettingsLinkRow title={t('settings.statusSignup')} onPress={() => void Linking.openURL(signup)} />
        </SettingsSection>
      ) : null}

      {provider === 'instance' ? (
        <SettingsSection title={t('settings.instanceName')} footer={`${t('settings.instanceHint')}\n\n${t('settings.statusUsage')}`}>
          <SettingsTextFieldRow
            label={t('settings.instanceUrl')}
            value={instanceUrl}
            onChange={setInstanceUrl}
            placeholder={t('settings.instanceUrlPlaceholder')}
            keyboard="url"
          />
          {savedValue ? <SettingsValueRow label={t('settings.instanceToken')} value={savedValue} /> : null}
          <SettingsTextFieldRow
            label={t('settings.instanceToken')}
            value={instanceToken}
            onChange={setInstanceToken}
            placeholder={t('settings.instanceTokenPlaceholder')}
            secure
          />
          <SettingsButtonRow
            label={t('settings.statusSave')}
            busyLabel={busy ? t('settings.statusChecking') : null}
            disabled={instanceSaveDisabled}
            onPress={() => void save()}
          />
          {message}
          {removeRow}
        </SettingsSection>
      ) : (
        <SettingsSection title={t('settings.statusKeyOf', { name })} footer={t('settings.statusUsage')}>
          {savedValue ? <SettingsValueRow label={t('settings.statusKey')} value={savedValue} /> : null}
          <SettingsTextFieldRow
            label={`${name} ${t('settings.statusKey')}`}
            value={key}
            onChange={setKey}
            placeholder={t('settings.statusKeyPlaceholder')}
            secure
          />
          <SettingsButtonRow
            label={t('settings.statusSave')}
            busyLabel={busy ? t('settings.statusChecking') : null}
            disabled={busy || !key.trim()}
            onPress={() => void save()}
          />
          {message}
          {removeRow}
        </SettingsSection>
      )}
    </SettingsList>
  );
}
