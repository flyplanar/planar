import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Platform } from 'react-native';
import {
  SettingsButtonRow,
  SettingsIntro,
  SettingsList,
  SettingsMessageRow,
  SettingsSection,
  SettingsTextFieldRow,
  SettingsToggleRow,
  SettingsValueRow,
} from '@/components/kit/settings-list';
import { formatMegabytes } from '@/components/format';
import { useSettings } from '@/settings/store';
import { syncBackgroundTasks } from '@/packs/background';
import {
  clearPlanarInstanceCredentials,
  discoverPlanarInstance,
  exchangePlanarAuthCode,
  getPlanarInstanceCredentials,
  getPlanarInstanceProfile,
  InstanceRequestError,
  revokeAndClearPlanarInstance,
  savePlanarInstanceCredentials,
  testPlanarInstance,
  type InstanceInfo,
  type InstanceProfile,
} from '@/providers/instance';
import { base64UrlEncode, createConnectUrl, InstanceAuthError, INSTANCE_REDIRECT_URI, readAuthCallback, sha256Base64ToUrl } from '@/providers/instance-auth';
import {
  BackupOperationError,
  getBackupOverview,
  initialRestoreOfferAvailable,
  previewBackupRestore,
  restoreBackupData,
  runBackupSync,
  type BackupSyncResult,
} from '@/backup/sync';

type Message = { key: string; values?: Record<string, string | number>; ok: boolean } | null;

export default function InstanceSettingsScreen() {
  const { t, i18n } = useTranslation();
  const { autoInstanceBackup, setAutoInstanceBackup, autoPrepare, widgetBackgroundUpdates, setStatusProvider } = useSettings();
  const [url, setUrl] = useState('');
  const [deviceToken, setDeviceToken] = useState('');
  const [showTokenForm, setShowTokenForm] = useState(false);
  const [hasCredentials, setHasCredentials] = useState(false);
  const [profile, setProfile] = useState<InstanceProfile | null>(null);
  const [info, setInfo] = useState<InstanceInfo | null>(null);
  const [lastBackupAt, setLastBackupAt] = useState<number | null>(null);
  const [usage, setUsage] = useState<{ bytes: number; quotaBytes: number | null } | null>(null);
  const [providerWarning, setProviderWarning] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyKind, setBusyKind] = useState<'connect' | 'backup' | 'restore' | 'disconnect' | null>(null);
  const [message, setMessage] = useState<Message>(null);

  const loadConnection = useCallback(async () => {
    const credentials = await getPlanarInstanceCredentials().catch(() => null);
    if (!credentials) return;
    setHasCredentials(true);
    setUrl(credentials.url);
    try {
      const [discovered, account] = await Promise.all([
        discoverPlanarInstance(credentials.url),
        getPlanarInstanceProfile(credentials),
      ]);
      setInfo(discovered.info);
      setProfile(account);
      if (!discovered.info.features.status) {
        setProviderWarning('settings.instanceProviderMissing');
      } else {
        const status = await testPlanarInstance(credentials.url, credentials.token);
        setProviderWarning(status === 'provider-not-configured'
          ? 'settings.instanceProviderMissing'
          : status === 'provider-unavailable' ? 'settings.instanceProviderUnavailable' : null);
      }
      if (discovered.info.features.backup) {
        const overview = await getBackupOverview();
        setUsage(overview.usage);
        setLastBackupAt(overview.lastSyncedAt);
      }
    } catch (error) {
      setMessage(messageForError(error));
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void loadConnection(), 0);
    return () => clearTimeout(timer);
  }, [loadConnection]);

  const connectInBrowser = async () => {
    setBusy(true);
    setBusyKind('connect');
    setMessage(null);
    try {
      const discovered = await discoverPlanarInstance(url);
      const [stateBytes, verifierBytes] = await Promise.all([Crypto.getRandomBytesAsync(24), Crypto.getRandomBytesAsync(32)]);
      const state = base64UrlEncode(stateBytes);
      const verifier = base64UrlEncode(verifierBytes);
      const challengeBase64 = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
        encoding: Crypto.CryptoEncoding.BASE64,
      });
      const challenge = sha256Base64ToUrl(challengeBase64);
      const connectUrl = createConnectUrl(discovered.url, state, challenge, `Planar ${Platform.OS}`);
      const result = await WebBrowser.openAuthSessionAsync(connectUrl, INSTANCE_REDIRECT_URI);
      if (result.type !== 'success') {
        setMessage({ key: 'settings.instanceConnectCanceled', ok: false });
        return;
      }
      const code = readAuthCallback(result.url, state);
      const tokens = await exchangePlanarAuthCode(discovered.url, code, verifier);
      const providerStatus = await testPlanarInstance(discovered.url, tokens.token);
      if (providerStatus === 'auth') {
        setMessage({ key: 'settings.instanceAuthFailed', ok: false });
        return;
      }
      const providerWarning = providerStatus === 'provider-not-configured'
        ? 'settings.instanceProviderMissing'
        : providerStatus === 'provider-unavailable' ? 'settings.instanceProviderUnavailable' : null;
      await finishConnection(discovered.url, tokens, discovered.info, providerWarning);
    } catch (error) {
      setMessage(messageForError(error));
    } finally {
      setBusy(false);
      setBusyKind(null);
    }
  };

  const connectWithDeviceToken = async () => {
    if (!deviceToken.trim()) return;
    setBusy(true);
    setBusyKind('connect');
    setMessage(null);
    try {
      const discovered = await discoverPlanarInstance(url);
      const outcome = await testPlanarInstance(discovered.url, deviceToken.trim());
      if (outcome === 'auth') {
        setMessage({ key: 'settings.instanceAuthFailed', ok: false });
        return;
      }
      if (outcome === 'error') {
        setMessage({ key: 'settings.instanceNetworkUnavailable', ok: false });
        return;
      }
      const credentials = { url: discovered.url, token: deviceToken.trim() };
      const account = await getPlanarInstanceProfile(credentials);
      const providerWarning = outcome === 'provider-not-configured'
        ? 'settings.instanceProviderMissing'
        : outcome === 'provider-unavailable' ? 'settings.instanceProviderUnavailable' : null;
      await finishConnection(discovered.url, { ...account, token: credentials.token }, discovered.info, providerWarning);
      setDeviceToken('');
    } catch (error) {
      setMessage(messageForError(error));
    } finally {
      setBusy(false);
      setBusyKind(null);
    }
  };

  const finishConnection = async (
    instanceUrl: string,
    account: InstanceProfile & { token: string },
    instanceInfo: InstanceInfo,
    providerMessage: string | null,
  ) => {
    await savePlanarInstanceCredentials(instanceUrl, account.token);
    setHasCredentials(true);
    setUrl(instanceUrl);
    setInfo(instanceInfo);
    setProfile({ device: account.device, user: account.user });
    setProviderWarning(providerMessage);
    setStatusProvider('instance');
    setAutoInstanceBackup(true);
    void syncBackgroundTasks(autoPrepare, widgetBackgroundUpdates, true);
    setMessage(providerMessage ? { key: providerMessage, ok: false } : { key: 'settings.instanceConnected', ok: true });

    const sync = await runBackupSync({ automatic: true });
    if (sync.kind === 'ok') {
      setUsage(sync.usage);
      setLastBackupAt(sync.lastSyncedAt);
    } else if (sync.kind === 'auth-required') {
      setMessage({ key: 'settings.instanceBackupAuth', ok: false });
    } else if (sync.kind !== 'automatic-disabled') {
      setMessage(messageForSync(sync));
    }
    if (await initialRestoreOfferAvailable()) await offerRestore();
  };

  const syncNow = async () => {
    setBusy(true);
    setBusyKind('backup');
    setMessage(null);
    try {
      const result = await runBackupSync();
      setMessage(messageForSync(result));
      if (result.kind === 'ok') {
        setUsage(result.usage);
        setLastBackupAt(result.lastSyncedAt);
      }
    } catch {
      setMessage({ key: 'settings.instanceBackupError', ok: false });
    } finally {
      setBusy(false);
      setBusyKind(null);
    }
  };

  const runRestore = async () => {
    setBusy(true);
    setBusyKind('restore');
    setMessage(null);
    try {
      const result = await restoreBackupData();
      setMessage({ key: result.tracksSkippedWifi ? 'settings.instanceRestoreSkippedWifi' : 'settings.instanceRestoreComplete', ok: true,
        values: result.tracksSkippedWifi ? undefined : { flights: result.flights, tracks: result.tracks } });
      await loadConnection();
    } catch (error) {
      setMessage(messageForOperationError(error));
    } finally {
      setBusy(false);
      setBusyKind(null);
    }
  };

  const offerRestore = async () => {
    try {
      const preview = await previewBackupRestore();
      if (preview.flights + preview.tracks === 0) return;
      Alert.alert(t('settings.instanceRestoreConfirmTitle'), t('settings.instanceRestoreConfirmBody', { flights: preview.flights, tracks: preview.tracks }), [
        { text: t('settings.cancel'), style: 'cancel' },
        { text: t('settings.instanceRestore'), onPress: () => void runRestore() },
      ]);
    } catch (error) {
      setMessage(messageForOperationError(error));
    }
  };

  const requestRestore = async () => {
    setBusy(true);
    setBusyKind('restore');
    try {
      const preview = await previewBackupRestore();
      if (preview.flights + preview.tracks === 0) {
        setMessage({ key: 'settings.instanceRestoreComplete', values: { flights: 0, tracks: 0 }, ok: true });
        return;
      }
      Alert.alert(t('settings.instanceRestoreConfirmTitle'), t('settings.instanceRestoreConfirmBody', { flights: preview.flights, tracks: preview.tracks }), [
        { text: t('settings.cancel'), style: 'cancel' },
        { text: t('settings.instanceRestore'), onPress: () => void runRestore() },
      ]);
    } catch (error) {
      setMessage(messageForOperationError(error));
    } finally {
      setBusy(false);
      setBusyKind(null);
    }
  };

  const disconnect = () => {
    Alert.alert(t('settings.instanceDisconnect'), t('settings.instanceDisconnectBody'), [
      { text: t('settings.cancel'), style: 'cancel' },
      {
        text: t('settings.instanceDisconnect'),
        style: 'destructive',
        onPress: () => void performDisconnect(),
      },
    ]);
  };

  const performDisconnect = async () => {
    setBusy(true);
    setBusyKind('disconnect');
    const result = await revokeAndClearPlanarInstance().catch(async () => {
      await clearPlanarInstanceCredentials().catch(() => undefined);
      return 'offline' as const;
    });
    setHasCredentials(false);
    setInfo(null);
    setProfile(null);
    setProviderWarning(null);
    setUsage(null);
    setLastBackupAt(null);
    setDeviceToken('');
    setMessage({ key: result === 'revoked' ? 'settings.instanceDisconnected' : 'settings.instanceDisconnectedOffline', ok: result === 'revoked' });
    setBusy(false);
    setBusyKind(null);
  };

  const lastBackup = lastBackupAt === null
    ? t('settings.instanceNeverBackedUp')
    : new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(lastBackupAt));
  const storageValue = usage
    ? usage.quotaBytes === null
      ? formatMegabytes(usage.bytes, i18n.language)
      : `${formatMegabytes(usage.bytes, i18n.language)} / ${formatMegabytes(usage.quotaBytes, i18n.language)}`
    : '—';
  const translatedMessage = message ? (
    <SettingsMessageRow tone={message.ok ? 'success' : 'warning'} text={message.values ? t(message.key, message.values) : t(message.key)} />
  ) : null;

  return (
    <>
      <Stack.Screen options={{ title: t('settings.instanceNavTitle') }} />
      <SettingsList>
        {hasCredentials ? (
          <>
            <SettingsSection title={t('settings.instanceName')} footer={t('settings.instanceBackupHint')}>
              <SettingsValueRow label={t('settings.instanceConnected')} value={info?.name ?? url} />
              <SettingsValueRow label={t('settings.instanceAccount')} value={profile ? `${profile.user.name} · ${profile.user.email}` : '—'} />
              <SettingsValueRow label={t('settings.instanceLastBackup')} value={lastBackup} />
              <SettingsValueRow label={t('settings.instanceStorageUsed')} value={storageValue} />
              <SettingsButtonRow
                label={t('settings.instanceBackupNow')}
                busyLabel={busyKind === 'backup' ? t('settings.instanceConnectBusy') : null}
                disabled={busy}
                onPress={() => void syncNow()}
              />
              <SettingsButtonRow
                label={t('settings.instanceRestore')}
                busyLabel={busyKind === 'restore' ? t('settings.instanceConnectBusy') : null}
                disabled={busy}
                onPress={() => void requestRestore()}
              />
              <SettingsToggleRow
                label={t('settings.instanceBackupAutomatic')}
                value={autoInstanceBackup}
                onChange={(on) => {
                  setAutoInstanceBackup(on);
                  void syncBackgroundTasks(autoPrepare, widgetBackgroundUpdates, on);
                }}
              />
              {translatedMessage}
              {message?.key === 'settings.instanceBackupAuth' || message?.key === 'settings.instanceAuthFailed' ? (
                <SettingsButtonRow label={t('settings.instanceReconnect')} disabled={busy} onPress={() => void connectInBrowser()} />
              ) : null}
              <SettingsButtonRow label={t('settings.instanceDisconnect')} destructive disabled={busy} onPress={disconnect} />
            </SettingsSection>
            {providerWarning ? (
              <SettingsSection>
                <SettingsMessageRow tone="warning" text={t(providerWarning)} />
              </SettingsSection>
            ) : null}
          </>
        ) : (
          <>
            <SettingsIntro text={t('settings.instanceIntro')} />
            <SettingsSection>
              <SettingsTextFieldRow
                label={t('settings.instanceUrl')}
                value={url}
                onChange={(value) => {
                  setUrl(value);
                  setMessage(null);
                }}
                placeholder={t('settings.instanceUrlPlaceholder')}
                keyboard="url"
              />
              <SettingsButtonRow
                label={t('settings.instanceConnect')}
                busyLabel={busyKind === 'connect' ? t('settings.instanceConnectBusy') : null}
                disabled={busy || !url.trim()}
                onPress={() => void connectInBrowser()}
              />
              {translatedMessage}
            </SettingsSection>
            <SettingsSection>
              <SettingsButtonRow
                label={t(showTokenForm ? 'settings.instanceManualToken' : 'settings.instanceUseToken')}
                disabled={busy}
                onPress={() => setShowTokenForm((show) => !show)}
              />
              {showTokenForm ? (
                <>
                  <SettingsTextFieldRow
                    label={t('settings.instanceToken')}
                    value={deviceToken}
                    onChange={setDeviceToken}
                    placeholder={t('settings.instanceTokenPlaceholder')}
                    secure
                  />
                  <SettingsButtonRow
                    label={t('settings.instanceUseToken')}
                    busyLabel={busyKind === 'connect' ? t('settings.instanceConnectBusy') : null}
                    disabled={busy || !url.trim() || !deviceToken.trim()}
                    onPress={() => void connectWithDeviceToken()}
                  />
                </>
              ) : null}
            </SettingsSection>
          </>
        )}
      </SettingsList>
    </>
  );
}

function messageForSync(result: BackupSyncResult): Message {
  switch (result.kind) {
    case 'ok':
      return result.tracksSkippedWifi
        ? { key: 'settings.instanceRestoreSkippedWifi', ok: true }
        : { key: 'settings.instanceBackupComplete', values: { flights: result.flights, tracks: result.tracks }, ok: true };
    case 'disconnected': return { key: 'settings.instanceBackupDisconnected', ok: false };
    case 'auth-required': return { key: 'settings.instanceBackupAuth', ok: false };
    case 'offline': return { key: 'settings.instanceBackupOffline', ok: false };
    case 'tracking': return { key: 'settings.instanceBackupTracking', ok: false };
    case 'unsupported': return { key: 'settings.instanceBackupUnsupported', ok: false };
    case 'rate-limited': return { key: 'settings.instanceBackupRateLimited', values: { time: new Date(result.retryAt).toLocaleTimeString() }, ok: false };
    case 'payload-too-large': return { key: 'settings.instanceBackupTooLarge', ok: false };
    case 'invalid-data': return { key: 'settings.instanceBackupInvalidResponse', ok: false };
    case 'automatic-disabled': return null;
    case 'error': return { key: 'settings.instanceBackupError', ok: false };
  }
}

function messageForOperationError(error: unknown): Message {
  if (error instanceof BackupOperationError) return messageForSync(error.result);
  const value = error instanceof Error ? error.message : '';
  if (value === 'auth-required') return { key: 'settings.instanceBackupAuth', ok: false };
  if (value === 'offline') return { key: 'settings.instanceBackupOffline', ok: false };
  if (value === 'tracking') return { key: 'settings.instanceBackupTracking', ok: false };
  if (value === 'unsupported') return { key: 'settings.instanceBackupUnsupported', ok: false };
  if (value === 'invalid-data') return { key: 'settings.instanceBackupInvalidResponse', ok: false };
  return { key: 'settings.instanceBackupError', ok: false };
}

function messageForError(error: unknown): Message {
  if (error instanceof InstanceAuthError) {
    switch (error.reason) {
      case 'access-denied': return { key: 'settings.instanceAccessDenied', ok: false };
      case 'state-mismatch':
      case 'invalid-callback': return { key: 'settings.instanceInvalidResponse', ok: false };
    }
  }
  if (error instanceof InstanceRequestError) {
    switch (error.reason) {
      case 'not-found': return { key: 'settings.instanceOldServer', ok: false };
      case 'setup-required': return { key: 'settings.instanceSetupRequired', ok: false };
      case 'invalid-url': return { key: 'settings.instanceHttpsRequired', ok: false };
      case 'network': return { key: 'settings.instanceNetworkUnavailable', ok: false };
      case 'invalid-response': return { key: 'settings.instanceInvalidResponse', ok: false };
      case 'http': return error.status === 401
        ? { key: 'settings.instanceAuthFailed', ok: false }
        : { key: 'settings.instanceBackupError', ok: false };
    }
  }
  return { key: 'settings.instanceNetworkUnavailable', ok: false };
}
