import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { formatMegabytes } from '@/components/format';
import { AppText, Card } from '@/components/ui';
import { syncBackgroundTasks } from '@/packs/background';
import { syncReminders } from '@/notifications/reminders';
import { deletePack, listDownloadedPacks, resetManifest, type PackListItem } from '@/packs/manager';
import { dataBaseUrl, fetchManifest } from '@/packs/remote';
import { DEFAULT_DATA_BASE_URL, DEFAULT_OVERPASS_URL } from '@planar/shared';
import { useSettings } from '@/settings/store';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { useTabBarClearance } from '@/components/tab-clearance';

function TextButton({ label, onPress, tone }: { label: string; onPress: () => void; tone?: 'danger' }) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8} style={styles.textButton}>
      <AppText style={{ color: tone === 'danger' ? colors.danger : colors.accent }}>{label}</AppText>
    </Pressable>
  );
}

export default function PacksScreen() {
  const clearance = useTabBarClearance();
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const {
    dataBaseUrl: customUrl,
    setDataBaseUrl,
    overpassUrl: customOverpassUrl,
    setOverpassUrl,
    autoPrepare,
    setAutoPrepare,
    widgetBackgroundUpdates,
    wifiOnly,
    setWifiOnly,
  } = useSettings();
  const [packs, setPacks] = useState<PackListItem[] | null>(null);
  const [url, setUrl] = useState(customUrl ?? '');
  const [check, setCheck] = useState<{ ok: boolean; text: string } | null>(null);
  const [overpassInput, setOverpassInput] = useState(customOverpassUrl ?? '');
  const [overpassMessage, setOverpassMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const mb = (b: number) => formatMegabytes(b, i18n.language);

  const reload = useCallback(() => {
    void listDownloadedPacks().then(setPacks);
  }, []);
  useFocusEffect(reload);

  const confirmDelete = (p: PackListItem) =>
    Alert.alert(t('settings.deletePackConfirm'), undefined, [
      { text: t('settings.cancel'), style: 'cancel' },
      { text: t('settings.deletePack'), style: 'destructive', onPress: () => void deletePack(p).then(() => (reload(), syncReminders())) },
    ]);

  // Checks the address typed in the field, saved or not.
  const checkSource = async () => {
    setCheck(null);
    try {
      const m = await fetchManifest(url.trim() || DEFAULT_DATA_BASE_URL);
      setCheck({ ok: true, text: t('settings.dataSourceOk', { tag: m.tag, count: m.files.length }) });
    } catch (e) {
      setCheck({ ok: false, text: t('settings.dataSourceError', { message: e instanceof Error ? e.message : String(e) }) });
    }
  };

  const saveOverpassSource = () => {
    const endpoint = overpassInput.trim();
    if (endpoint) {
      try {
        const parsed = new URL(endpoint);
        // HTTPS only: release builds block cleartext traffic (Android) and plain HTTP (iOS ATS).
        if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password) throw new Error();
      } catch {
        setOverpassMessage({ ok: false, text: t('settings.overpassInvalid') });
        return;
      }
    }
    setOverpassUrl(endpoint || null);
    setOverpassMessage({ ok: true, text: t('settings.overpassSaved') });
  };

  const total = packs?.reduce((s, p) => s + p.bytes, 0) ?? 0;
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[styles.content, clearance]} keyboardShouldPersistTaps="handled">
      <Card style={styles.source}>
        <ToggleRow
          label={t('settings.autoPrepare')}
          hint={t('settings.autoPrepareHint')}
          value={autoPrepare}
          onChange={(on) => {
            setAutoPrepare(on);
            void syncBackgroundTasks(on, widgetBackgroundUpdates);
          }}
        />
        {autoPrepare ? <ToggleRow label={t('settings.wifiOnly')} value={wifiOnly} onChange={setWifiOnly} /> : null}
      </Card>
      <AppText variant="headline">{t('settings.packsTotal', { size: mb(total) })}</AppText>
      {packs && !packs.length ? <AppText muted>{t('settings.packsEmpty')}</AppText> : null}
      {packs?.map((p) => (
        <Card key={p.id} style={styles.row}>
          <View style={styles.flex}>
            <AppText>
              {p.kind === 'world'
                ? t('settings.worldPack')
                : p.kind === 'terrain'
                  ? p.route
                    ? t('settings.terrainFor', { route: p.route })
                    : t('settings.orphanPack')
                  : p.kind === 'poi'
                    ? p.route
                      ? t('settings.poisFor', { route: p.route })
                      : t('settings.orphanPack')
                  : p.kind === 'airport'
                  ? t('settings.airportPlan', { code: p.id.slice('airport:'.length) })
                  : p.route
                    ? t('settings.corridorFor', { route: p.route })
                    : t('settings.orphanPack')}
            </AppText>
            <AppText variant="caption" muted>
              {mb(p.bytes)} · {p.data_tag}
            </AppText>
          </View>
          <TextButton label={t('settings.deletePack')} tone="danger" onPress={() => confirmDelete(p)} />
        </Card>
      ))}

      <Card style={styles.source}>
        <AppText variant="headline" accessibilityRole="header">
          {t('settings.dataSource')}
        </AppText>
        <AppText variant="caption" muted>
          {t('settings.dataSourceHint')}
        </AppText>
        <TextInput
          value={url}
          onChangeText={setUrl}
          placeholder={dataBaseUrl()}
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          accessibilityLabel={t('settings.dataSource')}
          style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceMuted }]}
        />
        <View style={styles.actions}>
          <TextButton
            label={t('settings.dataSourceSave')}
            onPress={() => {
              setDataBaseUrl(url);
              resetManifest();
              setCheck(null);
            }}
          />
          <TextButton
            label={t('settings.dataSourceReset')}
            onPress={() => {
              setUrl('');
              setDataBaseUrl(null);
              resetManifest();
              setCheck(null);
            }}
          />
          <TextButton label={t('settings.dataSourceCheck')} onPress={() => void checkSource()} />
        </View>
        {check ? (
          <AppText variant="callout" style={{ color: check.ok ? colors.success : colors.warning }} accessibilityLiveRegion="polite">
            {check.text}
          </AppText>
        ) : null}
      </Card>
      <Card style={styles.source}>
        <AppText variant="headline" accessibilityRole="header">
          {t('settings.overpassEndpoint')}
        </AppText>
        <AppText variant="caption" muted>
          {t('settings.overpassHint')}
        </AppText>
        <TextInput
          value={overpassInput}
          onChangeText={(value) => {
            setOverpassInput(value);
            setOverpassMessage(null);
          }}
          placeholder={DEFAULT_OVERPASS_URL}
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          accessibilityLabel={t('settings.overpassEndpoint')}
          style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceMuted }]}
        />
        <View style={styles.actions}>
          <TextButton label={t('settings.overpassSave')} onPress={saveOverpassSource} />
          <TextButton
            label={t('settings.overpassReset')}
            onPress={() => {
              setOverpassInput('');
              setOverpassUrl(null);
              setOverpassMessage({ ok: true, text: t('settings.overpassSaved') });
            }}
          />
        </View>
        {overpassMessage ? (
          <AppText variant="callout" style={{ color: overpassMessage.ok ? colors.success : colors.warning }} accessibilityLiveRegion="polite">
            {overpassMessage.text}
          </AppText>
        ) : null}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1, gap: 2 },
  source: { gap: spacing.sm, marginTop: spacing.lg },
  input: { borderRadius: radius.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.md, fontSize: 15 },
  actions: { flexDirection: 'row', gap: spacing.lg },
  textButton: { paddingVertical: spacing.xs, minHeight: 44, justifyContent: 'center' },
});

function ToggleRow({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={toggle.row}>
      <View style={toggle.text}>
        <AppText>{label}</AppText>
        {hint ? (
          <AppText variant="caption" muted>
            {hint}
          </AppText>
        ) : null}
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} />
    </View>
  );
}

const toggle = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  text: { flex: 1, gap: 2 },
});
