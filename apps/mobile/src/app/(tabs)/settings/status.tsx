import { AERODATABOX_GATEWAYS, AERODATABOX_URL, type AeroDataBoxGateway } from '@planar/shared';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useTabBarClearance } from '@/components/tab-clearance';
import { AppText, Card } from '@/components/ui';
import { clearStatusKey, getStatusKey, setStatusKey, testStatusKey } from '@/providers/flight-status';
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
  const { statusGateway, setStatusGateway } = useSettings();
  const [gateway, setGateway] = useState<AeroDataBoxGateway>(statusGateway);
  const [saved, setSaved] = useState<string | null>(null);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void getStatusKey()
      .then(setSaved)
      .catch(() => setSaved(null));
  }, []);

  const save = async () => {
    const value = key.trim();
    if (!value) return;
    setBusy(true);
    setResult(null);
    try {
      const outcome = await testStatusKey(value, gateway);
      if (outcome === 'auth') {
        setResult({ ok: false, text: t('settings.statusAuth') });
        return;
      }
      await setStatusKey(value);
      setStatusGateway(gateway);
      setSaved(value);
      setKey('');
      setResult({
        ok: outcome === 'ok',
        text: t(outcome === 'ok' ? 'settings.statusOk' : outcome === 'quota' ? 'settings.statusQuota' : 'settings.statusUnchecked'),
      });
    } catch (e) {
      setResult({ ok: false, text: t('settings.statusSaveError', { message: e instanceof Error ? e.message : String(e) }) });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    try {
      await clearStatusKey();
      setSaved(null);
      setResult(null);
    } catch (e) {
      setResult({ ok: false, text: t('settings.statusSaveError', { message: e instanceof Error ? e.message : String(e) }) });
    }
  };

  // With a key already saved, a gateway change applies to it at once (it may have been the
  // wrong one); otherwise it is saved together with the next key.
  const chooseGateway = (g: AeroDataBoxGateway) => {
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
          {t('settings.statusGateway')}
        </AppText>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {AERODATABOX_GATEWAYS.map((g) => {
            const on = g === gateway;
            return (
              <Pressable
                key={g}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                onPress={() => chooseGateway(g)}
                style={[styles.chip, { backgroundColor: on ? colors.accent : colors.surfaceMuted }]}
              >
                <AppText variant="callout" style={{ color: on ? colors.accentText : colors.text }}>
                  {t(`settings.statusGateways.${g}`)}
                </AppText>
              </Pressable>
            );
          })}
        </View>
        <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(SIGNUP[gateway])} hitSlop={8} style={styles.textButton}>
          <AppText style={{ color: colors.accent }}>{t('settings.statusSignup')}</AppText>
        </Pressable>
      </Card>

      <Card style={styles.card}>
        <AppText variant="headline" accessibilityRole="header">
          {t('settings.statusKey')}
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
          accessibilityLabel={t('settings.statusKey')}
          style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceMuted }]}
        />
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" onPress={() => void save()} disabled={busy || !key.trim()} hitSlop={8} style={styles.textButton}>
            <AppText style={{ color: colors.accent, opacity: busy || !key.trim() ? 0.4 : 1 }}>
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
  chip: { borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, minHeight: 36, justifyContent: 'center' },
  input: { borderRadius: radius.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.md, fontSize: 15 },
  actions: { flexDirection: 'row', gap: spacing.lg },
  textButton: { paddingVertical: spacing.xs, minHeight: 44, justifyContent: 'center' },
});
