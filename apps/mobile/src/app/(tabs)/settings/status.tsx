import { AERODATABOX_GATEWAYS, AERODATABOX_URL, STATUS_PROVIDER_INFO, STATUS_PROVIDERS, type AeroDataBoxGateway, type StatusProviderId } from '@planar/shared';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useTabBarClearance } from '@/components/tab-clearance';
import { AppText, Card } from '@/components/ui';
import { clearStatusKey, getStatusKey, setStatusKey, testStatusKey } from '@/providers/flight-status';
import { clearPlanarInstanceCredentials, getPlanarInstanceCredentials, savePlanarInstanceCredentials, testPlanarInstance } from '@/providers/instance';
import { useSettings } from '@/settings/store';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

/** Where to sign up for a key, per gateway (from the AeroDataBox API specs). */
const SIGNUP: Record<AeroDataBoxGateway, string> = {
  rapidapi: 'https://rapid.aerodatabox.com/pricing',
  apimarket: 'https://apimarket.aerodatabox.com/',
  direct: AERODATABOX_URL,
};

export default function StatusSettingsScreen() {
  const clearance = useTabBarClearance();
  const { t } = useTranslation();
  const { colors } = useTheme();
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

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[styles.content, clearance]} keyboardShouldPersistTaps="handled">
      <AppText variant="callout" muted>
        {t('settings.statusIntro')}
      </AppText>

      <Card style={styles.card}>
        <AppText variant="headline" accessibilityRole="header">
          {t('settings.statusProvider')}
        </AppText>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {STATUS_PROVIDERS.map((p) => {
            const on = p === provider;
            return (
              <Pressable
                key={p}
                accessibilityRole="radio"
                accessibilityLabel={`${t('settings.statusProvider')}: ${STATUS_PROVIDER_INFO[p].name}`}
                accessibilityState={{ selected: on, disabled: busy }}
                onPress={() => chooseProvider(p)}
                disabled={busy}
                style={[styles.chip, { backgroundColor: on ? colors.accent : colors.surfaceMuted }]}
              >
                <AppText variant="callout" style={{ color: on ? colors.accentText : colors.text }}>
                  {STATUS_PROVIDER_INFO[p].name}
                </AppText>
              </Pressable>
            );
          })}
        </View>
        <AppText variant="callout" muted>
          {t(`settings.statusProviderHints.${provider}`)}
        </AppText>
        {provider !== 'aerodatabox' && provider !== 'instance' ? (
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(signup)} hitSlop={8} style={styles.textButton}>
            <AppText style={{ color: colors.accent }}>{t('settings.statusSignupAt', { name })}</AppText>
          </Pressable>
        ) : null}
      </Card>

      {provider === 'aerodatabox' ? (
        <Card style={styles.card}>
          <AppText variant="headline" accessibilityRole="header">
            {t('settings.statusGateway')}
          </AppText>
          <View style={styles.chips} accessibilityRole="radiogroup">
            {AERODATABOX_GATEWAYS.map((g) => {
              const on = g === gateway;
              return (
                <Pressable
                  key={g}
                  accessibilityRole="radio"
                  accessibilityLabel={`${t('settings.statusGateway')}: ${t(`settings.statusGateways.${g}`)}`}
                  accessibilityState={{ selected: on, disabled: busy }}
                  onPress={() => chooseGateway(g)}
                  disabled={busy}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: on ? colors.accent : colors.surfaceMuted,
                    },
                  ]}
                >
                  <AppText variant="callout" style={{ color: on ? colors.accentText : colors.text }}>
                    {t(`settings.statusGateways.${g}`)}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(signup)} hitSlop={8} style={styles.textButton}>
            <AppText style={{ color: colors.accent }}>{t('settings.statusSignup')}</AppText>
          </Pressable>
        </Card>
      ) : null}

      {provider === 'instance' ? (
        <Card style={styles.card}>
          <AppText variant="headline" accessibilityRole="header">
            {t('settings.instanceName')}
          </AppText>
          <AppText variant="callout" muted>{t('settings.instanceHint')}</AppText>
          <TextInput
            value={instanceUrl}
            onChangeText={setInstanceUrl}
            placeholder={t('settings.instanceUrlPlaceholder')}
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            accessibilityLabel={t('settings.instanceUrl')}
            style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceMuted }]}
          />
          {saved ? <AppText variant="callout" muted>{t('settings.statusKeySaved', { last: saved.slice(-4) })}</AppText> : null}
          <TextInput
            value={instanceToken}
            onChangeText={setInstanceToken}
            placeholder={t('settings.instanceTokenPlaceholder')}
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            textContentType="none"
            accessibilityLabel={t('settings.instanceToken')}
            style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceMuted }]}
          />
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ busy, disabled: instanceSaveDisabled }}
              onPress={() => void save()}
              disabled={instanceSaveDisabled}
              hitSlop={8}
              style={styles.textButton}
            >
              <AppText style={{ color: colors.accent, opacity: instanceSaveDisabled ? 0.4 : 1 }}>
                {busy ? t('settings.statusChecking') : t('settings.statusSave')}
              </AppText>
            </Pressable>
            {saved ? (
              <Pressable accessibilityRole="button" onPress={() => void remove()} hitSlop={8} style={styles.textButton}>
                <AppText style={{ color: colors.danger }}>{t('settings.statusRemove')}</AppText>
              </Pressable>
            ) : null}
          </View>
          {result ? (
            <AppText variant="callout" style={{ color: result.ok ? colors.success : colors.warning }} accessibilityLiveRegion="polite">
              {result.text}
            </AppText>
          ) : null}
        </Card>
      ) : (
      <Card style={styles.card}>
        <AppText variant="headline" accessibilityRole="header">
          {t('settings.statusKeyOf', { name })}
        </AppText>
        {saved ? (
          <AppText variant="callout" muted>
            {t('settings.statusKeySaved', { last: saved.slice(-4) })}
          </AppText>
        ) : null}
        <TextInput
          value={key}
          onChangeText={setKey}
          placeholder={t('settings.statusKeyPlaceholder')}
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          textContentType="none"
          accessibilityLabel={`${name} ${t('settings.statusKey')}`}
          style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceMuted }]}
        />
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ busy, disabled: busy || !key.trim() }}
            onPress={() => void save()}
            disabled={busy || !key.trim()}
            hitSlop={8}
            style={styles.textButton}
          >
            <AppText
              style={{
                color: colors.accent,
                opacity: busy || !key.trim() ? 0.4 : 1,
              }}
            >
              {busy ? t('settings.statusChecking') : t('settings.statusSave')}
            </AppText>
          </Pressable>
          {saved ? (
            <Pressable accessibilityRole="button" onPress={() => void remove()} hitSlop={8} style={styles.textButton}>
              <AppText style={{ color: colors.danger }}>{t('settings.statusRemove')}</AppText>
            </Pressable>
          ) : null}
        </View>
        {result ? (
          <AppText variant="callout" style={{ color: result.ok ? colors.success : colors.warning }} accessibilityLiveRegion="polite">
            {result.text}
          </AppText>
        ) : null}
      </Card>
      )}

      <AppText variant="caption" muted>
        {t('settings.statusUsage')}
      </AppText>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md },
  card: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 36,
    justifyContent: 'center',
  },
  input: {
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: 15,
  },
  actions: { flexDirection: 'row', gap: spacing.lg },
  textButton: {
    paddingVertical: spacing.xs,
    minHeight: 44,
    justifyContent: 'center',
  },
});
