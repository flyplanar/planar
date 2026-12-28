import { AERODATABOX_GATEWAYS, AERODATABOX_URL, CAP_CHOICES, currentInstanceUsage, instanceRequestsLeft, STATUS_PROVIDER_INFO, STATUS_PROVIDERS, type AeroDataBoxGateway, type StatusProviderId } from '@planar/shared';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Linking } from 'react-native';
import {
  SETTINGS_ICONS,
  SettingsButtonRow,
  SettingsChoiceRow,
  SettingsIntro,
  SettingsLinkRow,
  SettingsList,
  SettingsMessageRow,
  SettingsNavRow,
  SettingsSection,
  SettingsTextFieldRow,
  SettingsToggleRow,
  SettingsValueRow,
} from '@/components/kit/settings-list';
import { useFlightsActivity } from '@/flights/activity';
import { completePastFlights, countPendingFlights } from '@/flights/history';
import { clearStatusKey, getStatusKey, leaveStatusProvider, refreshAccountUsage, refreshInstanceUsage, setStatusKey, testStatusKey } from '@/providers/flight-status';
import { getPlanarInstanceCredentials } from '@/providers/instance';
import { changeInstanceProvider, refreshInstanceProvider, useInstanceProvider } from '@/providers/instance-provider';
import { setUsageCap, summarizeUsage, useApiUsage } from '@/providers/usage';
import { useSettings } from '@/settings/store';

/** Where to sign up for a key, per gateway (from the AeroDataBox API specs). */
const SIGNUP: Record<AeroDataBoxGateway, string> = {
  rapidapi: 'https://rapid.aerodatabox.com/pricing',
  apimarket: 'https://apimarket.aerodatabox.com/',
  direct: AERODATABOX_URL,
};

export default function StatusSettingsScreen() {
  const { t, i18n } = useTranslation();
  const { statusProvider, setStatusProvider, statusGateway, setStatusGateway, completeFlights, setCompleteFlights } = useSettings();
  const usageState = useApiUsage();
  const [provider, setProvider] = useState<StatusProviderId>(statusProvider);
  const [gateway, setGateway] = useState<AeroDataBoxGateway>(statusGateway);
  const [saved, setSaved] = useState<string | null>(null);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  // The key shown is the selected provider's; one that already has a key becomes active at once.
  // On focus, because the instance is connected from its own screen.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      const stored = provider === 'instance' ? getPlanarInstanceCredentials().then((c) => c?.token ?? null) : getStatusKey(provider);
      void stored
        .catch(() => null)
        .then((k) => {
          if (!active) return;
          setSaved(k);
          if (k) setStatusProvider(provider);
        });
      return () => {
        active = false;
      };
    }, [provider, setStatusProvider]),
  );

  useFocusEffect(
    useCallback(() => {
      void refreshAccountUsage(true);
      void refreshInstanceUsage();
      void refreshInstanceProvider();
    }, []),
  );

  // Past flights without their real times, counted again as they are completed.
  const [pending, setPending] = useState(0);
  const { version, completing } = useFlightsActivity();
  useEffect(() => {
    // The version must really be used, or the React compiler drops it.
    let active = version >= 0 && completing === null;
    void countPendingFlights()
      .then((count) => active && setPending(count))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [completing, saved, version]);

  const money = new Intl.NumberFormat(i18n.language, { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol' });
  const amount = (value: number) =>
    provider === 'flightaware'
      ? money.format(value)
      : t(provider === 'aerodatabox' ? 'settings.usage.units' : 'settings.usage.requests', { count: value, value: value.toLocaleString(i18n.language) });
  const usage = provider === 'instance' || !saved ? null : summarizeUsage(usageState, provider);
  // Seen again on each focus and after each answer: the clock only matters when a day or a month ends.
  const [openedAt] = useState(() => Date.now());
  const instanceUsage = provider === 'instance' && saved && usageState.instance ? currentInstanceUsage(usageState.instance, Math.max(openedAt, usageState.instance.at)) : null;
  const instanceLeft = instanceUsage && instanceRequestsLeft(instanceUsage);
  const ofLimit = ({ used, limit }: { used: number; limit: number | null }) =>
    limit === null
      ? t('settings.usage.requests', { count: used, value: used.toLocaleString(i18n.language) })
      : t('settings.usage.of', { used: used.toLocaleString(i18n.language), cap: t('settings.usage.requests', { count: limit, value: limit.toLocaleString(i18n.language) }) });

  // The provider behind the instance: the same limits come with it as with a key of one's own.
  const known = useInstanceProvider((s) => s.choice);
  const choice = provider === 'instance' && saved ? known : null;
  const [changing, setChanging] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const change = async (next: Exclude<StatusProviderId, 'instance'>) => {
    if (next === choice?.current) return;
    setChanging(true);
    setRefusal(null);
    const outcome = await changeInstanceProvider(next);
    if (outcome !== 'ok') setRefusal(t(outcome === 'refused' ? 'settings.instanceProvider.refused' : 'settings.instanceProvider.error'));
    setChanging(false);
  };
  const flightAware = provider === 'flightaware' || choice?.current === 'flightaware';

  const name = STATUS_PROVIDER_INFO[provider].name;
  const signup = provider === 'aerodatabox' ? SIGNUP[gateway] : STATUS_PROVIDER_INFO[provider].signupUrl;

  const save = async () => {
    const value = key.trim();
    if (!value || provider === 'instance') return;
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
      await clearStatusKey(provider);
      setSaved(null);
      setResult(null);
      await leaveStatusProvider(provider);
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

  const providerOptions = STATUS_PROVIDERS.map((p) => ({
    value: p,
    label: p === 'instance' ? t('settings.instanceNavTitle') : STATUS_PROVIDER_INFO[p].name,
  }));
  const gatewayOptions = AERODATABOX_GATEWAYS.map((g) => ({ value: g, label: t(`settings.statusGateways.${g}`) }));
  const savedValue = saved ? `…${saved.slice(-4)}` : null;
  const message = result ? <SettingsMessageRow tone={result.ok ? 'success' : 'warning'} text={result.text} /> : null;
  const removeRow = saved ? <SettingsButtonRow label={t('settings.statusRemove')} destructive disabled={busy} onPress={confirmRemove} /> : null;

  return (
    <SettingsList>
      <SettingsIntro text={t('settings.statusIntro')} />

      <SettingsSection title={t('settings.statusProvider')} footer={t(`settings.statusProviderHints.${provider}`)}>
        <SettingsChoiceRow label={t('settings.statusProvider')} options={providerOptions} value={provider} onChange={chooseProvider} disabled={busy} />
        {provider === 'flightaware' ? <SettingsMessageRow tone="warning" text={t('settings.flightAwareLimits')} /> : null}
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
        <SettingsSection footer={t('settings.statusUsage')}>
          <SettingsNavRow
            title={t('settings.instanceNavTitle')}
            icon={SETTINGS_ICONS.instance}
            value={t(saved ? 'settings.instanceConnected' : 'settings.instanceNotConnected')}
            onPress={() => router.push('/settings/instance')}
          />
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
      {choice ? (
        <SettingsSection title={t('settings.instanceProvider.title')} footer={t(choice.canChange ? 'settings.instanceProvider.hint' : 'settings.instanceProvider.readOnly')}>
          {choice.canChange && choice.available.length > 1 ? (
            <SettingsChoiceRow
              label={t('settings.statusProvider')}
              options={choice.available.map((id) => ({ value: id, label: STATUS_PROVIDER_INFO[id].name }))}
              value={choice.current}
              onChange={(next) => void change(next)}
              disabled={changing}
            />
          ) : (
            <SettingsValueRow label={t('settings.statusProvider')} value={STATUS_PROVIDER_INFO[choice.current].name} />
          )}
          {flightAware ? <SettingsMessageRow tone="warning" text={t('settings.flightAwareLimits')} /> : null}
          {refusal ? <SettingsMessageRow tone="warning" text={refusal} /> : null}
        </SettingsSection>
      ) : null}
      {instanceUsage ? (
        <SettingsSection title={t('settings.usage.instanceTitle')} footer={t('settings.usage.how.instance')}>
          <SettingsValueRow
            label={t('settings.usage.left')}
            value={instanceLeft === null ? t('settings.usage.unlimited') : t('settings.usage.requests', { count: instanceLeft, value: instanceLeft.toLocaleString(i18n.language) })}
          />
          <SettingsValueRow label={t('settings.usage.today')} value={ofLimit(instanceUsage.day)} />
          <SettingsValueRow label={t('settings.usage.month')} value={ofLimit(instanceUsage.month)} />
          {instanceLeft === 0 ? <SettingsMessageRow tone="warning" text={t('settings.usage.instanceBlocked')} /> : null}
        </SettingsSection>
      ) : null}
      {usage && provider !== 'instance' ? (
        <SettingsSection title={t('settings.usage.title')} footer={t(`settings.usage.how.${provider}`)}>
          <SettingsValueRow label={t('settings.usage.used')} value={t('settings.usage.of', { used: provider === 'flightaware' ? amount(usage.used) : usage.used.toLocaleString(i18n.language), cap: amount(usage.cap) })} />
          <SettingsValueRow label={t('settings.usage.sent')} value={usage.requests.toLocaleString(i18n.language)} />
          {usage.resetAt !== null ? (
            <SettingsValueRow label={t('settings.usage.reset')} value={new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'long' }).format(usage.resetAt)} />
          ) : null}
          {usage.exhausted ? <SettingsMessageRow tone="warning" text={t('settings.usage.blocked', { name })} /> : null}
        </SettingsSection>
      ) : null}
      {usage && provider !== 'instance' ? (
        <SettingsSection title={t('settings.usage.limit')} footer={t('settings.usage.limitHint')}>
          <SettingsChoiceRow
            label={t('settings.usage.limit')}
            options={CAP_CHOICES[provider].map((cap) => ({ value: String(cap), label: amount(cap) }))}
            value={String(usage.cap)}
            onChange={(cap) => setUsageCap(provider, Number(cap))}
          />
        </SettingsSection>
      ) : null}

      <SettingsSection title={t('settings.past.title')} footer={t('settings.past.hint')}>
        <SettingsToggleRow label={t('settings.past.toggle')} value={completeFlights} onChange={setCompleteFlights} />
        {pending > 0 || completing !== null ? (
          <SettingsButtonRow
            label={t('settings.past.fetch', { count: pending })}
            busyLabel={completing !== null ? t('settings.past.fetching', { count: completing }) : null}
            onPress={() => void completePastFlights({ all: true })}
          />
        ) : null}
      </SettingsSection>
    </SettingsList>
  );
}
