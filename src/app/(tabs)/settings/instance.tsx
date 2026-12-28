import { router } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Linking, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SFSymbol } from 'expo-symbols';
import { showBackupOutcome } from '@/backup/activity';
import { Glyph } from '@/components/flights/glyph';
import { formatStorage } from '@/components/format';
import { chartColors, ChartCard, MAX_TEXT, Meter, PulseChart, Rings } from '@/components/instance/charts';
import { useBackup } from '@/components/instance/use-backup';
import { InstanceHeaderMenu } from '@/components/instance/header-menu';
import { TowerScene } from '@/components/instance/tower-scene';
import { PINGS, useInstanceDashboard } from '@/components/instance/use-dashboard';
import { AppText, PrimaryButton } from '@/components/ui';
import { savedShare, typicalMs } from '@/instance/overview';
import { leaveStatusProvider } from '@/providers/flight-status';
import { revokeAndClearPlanarInstance } from '@/providers/instance';
import { syncBackgroundTasks } from '@/packs/background';
import { useSettings } from '@/settings/store';
import { interruptBackup } from '@/tracking/reset-guard';
import { brand } from '@/theme/brand';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const NOTHING: ReadonlySet<string> = new Set();

/** The user's own Planar server as a control tower: one page that never scrolls, the scene takes the room left. */
export default function InstanceScreen() {
  const { t, i18n } = useTranslation();
  const { scheme, colors } = useTheme();
  const palette = chartColors[scheme];
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const { credentials, phone, overview, pings, lastSyncedAt, forget } = useInstanceDashboard();
  const { running, line, backUp, askRestore } = useBackup(lastSyncedAt);
  const { autoInstanceBackup, setAutoInstanceBackup, autoPrepare, widgetBackgroundUpdates } = useSettings();

  const online = overview?.state === 'online' ? overview : null;
  const contents = online?.contents ?? null;

  const disconnect = async () => {
    try {
      // A long upload must not hold the phone back.
      interruptBackup();
      const outcome = await revokeAndClearPlanarInstance();
      await leaveStatusProvider('instance');
      showBackupOutcome(null);
      forget();
      void syncBackgroundTasks(autoPrepare, widgetBackgroundUpdates);
      if (outcome === 'offline') Alert.alert(t('settings.instanceDisconnect'), t('instance.offlineDisconnect'));
    } catch (e) {
      Alert.alert(t('settings.instanceDisconnect'), t('settings.instanceSaveError', { message: e instanceof Error ? e.message : String(e) }));
    }
  };
  const confirmDisconnect = () =>
    Alert.alert(t('settings.instanceDisconnect'), t('settings.instanceDisconnectBody'), [
      { text: t('settings.cancel'), style: 'cancel' },
      { text: t('settings.instanceDisconnect'), style: 'destructive', onPress: () => void disconnect() },
    ]);

  const flights = savedShare(phone?.flightIds ?? [], contents?.flights ?? NOTHING);
  const tracks = savedShare(phone?.trackIds ?? [], contents?.tracks ?? NOTHING);
  const ms = typicalMs(pings);
  const time = ms === null || overview?.state === 'unreachable' || overview?.state === 'untrusted' ? '—' : t('instance.ms', { ms: Math.max(1, Math.round(ms)).toLocaleString(i18n.language) });
  const state = overview?.state ?? 'connecting';

  return (
    <View
      style={[
        styles.screen,
        { backgroundColor: colors.background, paddingTop: headerHeight + spacing.sm, paddingBottom: insets.bottom + spacing.sm },
      ]}
    >
      {credentials === undefined ? null : credentials ? (
        <>
          <InstanceHeaderMenu
            backup={
              contents
                ? {
                    busy: running !== null,
                    automatic: autoInstanceBackup,
                    onBackUp: backUp,
                    onRestore: askRestore,
                    onAutomaticChange: (on) => {
                      setAutoInstanceBackup(on);
                      void syncBackgroundTasks(autoPrepare, widgetBackgroundUpdates, on);
                    },
                  }
                : undefined
            }
            onOpenWeb={() => void Linking.openURL(credentials.url)}
            onDisconnect={confirmDisconnect}
          />
          <Hero
            awake={state === 'online'}
            title={online?.info?.name ?? t('settings.instanceNavTitle')}
            subtitle={[credentials.url.replace(/^https:\/\//, ''), online?.info?.version && `v${online.info.version}`].filter(Boolean).join('  ')}
            status={{ label: t(`instance.state.${state}`), color: STATE_COLOR[state] }}
          />
          <View style={styles.pair}>
            <ChartCard title={t('instance.responseTime')} style={styles.half} label={`${t('instance.responseTime')}, ${time}`}>
              <AppText maxFontSizeMultiplier={MAX_TEXT} variant="title" numberOfLines={1} style={styles.figure}>
                {time}
              </AppText>
              <PulseChart samples={pings} capacity={PINGS} />
            </ChartCard>
            <ChartCard
              title={t('instance.backup')}
              style={styles.half}
              label={
                contents
                  ? `${t('instance.backup')}, ${t('instance.savedFlights')} ${flights.saved}/${flights.total}, ${t('instance.savedTracks')} ${tracks.saved}/${tracks.total}`
                  : undefined
              }
            >
              {contents ? (
                <View style={styles.rings}>
                  <Rings
                    rings={[
                      { share: flights.share, color: palette.flights },
                      { share: tracks.share, color: palette.tracks },
                    ]}
                  />
                  <View style={styles.ringLabels}>
                    <RingLabel color={palette.flights} label={t('instance.savedFlights')} value={flights.total ? `${flights.saved}/${flights.total}` : '—'} />
                    <RingLabel color={palette.tracks} label={t('instance.savedTracks')} value={tracks.total ? `${tracks.saved}/${tracks.total}` : '—'} />
                  </View>
                </View>
              ) : (
                <AppText maxFontSizeMultiplier={MAX_TEXT} variant="caption" muted>
                  {t(online ? 'instance.noBackup' : state === 'refused' ? 'instance.signedOut' : 'instance.waiting')}
                </AppText>
              )}
            </ChartCard>
          </View>
          {contents ? (
            <ChartCard
              title={t('instance.storage')}
              value={
                contents.quotaBytes
                  ? t('instance.storageOf', {
                      used: formatStorage(contents.bytes, i18n.language),
                      total: formatStorage(contents.quotaBytes, i18n.language),
                    })
                  : formatStorage(contents.bytes, i18n.language)
              }
            >
              {contents.quotaBytes ? <Meter share={contents.bytes / contents.quotaBytes} color={palette.instance} /> : null}
              <View style={styles.line} accessible accessibilityLiveRegion="polite">
                {running ? <ActivityIndicator size="small" /> : <View style={[styles.chipDot, { backgroundColor: line.ok ? palette.tracks : palette.flights }]} />}
                <AppText maxFontSizeMultiplier={MAX_TEXT} variant="caption" muted numberOfLines={3} style={styles.lineText}>
                  {line.text}
                </AppText>
              </View>
            </ChartCard>
          ) : null}
          {state === 'refused' || state === 'untrusted' ? (
            <>
              <AppText maxFontSizeMultiplier={MAX_TEXT} variant="callout" muted style={styles.centered}>
                {t(state === 'refused' ? 'instance.error.auth' : 'instance.error.certificate')}
              </AppText>
              <PrimaryButton label={t('instance.reconnect')} onPress={() => router.push('/settings/instance-connect')} />
            </>
          ) : null}
        </>
      ) : (
        <>
          <Hero awake title={t('instance.heroTitle')} subtitle={t('instance.heroBody')} />
          <View style={styles.pair}>
            <Feature icon="externaldrive.fill.badge.checkmark" fallback="✓" color={brand.lagoon[1]} title={t('instance.backupTitle')} body={t('instance.backupBody')} />
            <Feature icon="bell.badge.fill" fallback="!" color={brand.sunset[1]} title={t('instance.alertsTitle')} body={t('instance.alertsBody')} />
          </View>
          <PrimaryButton label={t('instance.connect')} onPress={() => router.push('/settings/instance-connect')} />
        </>
      )}
    </View>
  );
}

/** Chip dots, on the dark top of the scene. */
const STATE_COLOR = { online: '#3EE0AE', connecting: '#FFC53D', unreachable: '#FF6B7A', refused: '#FF6B7A', untrusted: '#FF6B7A' } as const;

function Hero({ awake, title, subtitle, status }: {
  awake: boolean;
  title: string;
  subtitle: string;
  status?: { label: string; color: string };
}) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  return (
    <View
      style={styles.hero}
      onLayout={({ nativeEvent: { layout } }) => setSize({ width: Math.round(layout.width), height: Math.round(layout.height) })}
    >
      <TowerScene {...size} awake={awake} />
      <View style={styles.heroTop}>
        <View style={styles.heroText}>
          <AppText variant="title" numberOfLines={1} adjustsFontSizeToFit accessibilityRole="header" maxFontSizeMultiplier={MAX_TEXT} style={styles.heroTitle}>
            {title}
          </AppText>
          <AppText variant="callout" numberOfLines={2} maxFontSizeMultiplier={MAX_TEXT} style={styles.heroBody}>
            {subtitle}
          </AppText>
        </View>
        {status ? (
          <View style={styles.chip} accessible accessibilityLiveRegion="polite">
            <View style={[styles.chipDot, { backgroundColor: status.color }]} />
            <AppText variant="caption" maxFontSizeMultiplier={MAX_TEXT} style={styles.heroTitle}>
              {status.label}
            </AppText>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function RingLabel({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <View>
      <View style={styles.ringName}>
        <View style={[styles.chipDot, { backgroundColor: color }]} />
        <AppText maxFontSizeMultiplier={MAX_TEXT} variant="caption" muted numberOfLines={1}>
          {label}
        </AppText>
      </View>
      <AppText maxFontSizeMultiplier={MAX_TEXT} variant="headline" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
    </View>
  );
}

function Feature({ icon, fallback, color, title, body }: { icon: SFSymbol; fallback: string; color: string; title: string; body: string }) {
  const { colors } = useTheme();
  return (
    <View accessible style={[styles.feature, { backgroundColor: colors.surface }]}>
      <View style={[styles.featureIcon, { backgroundColor: color }]}>
        <Glyph ios={icon} fallback={fallback} size={18} color="#FFFFFF" />
      </View>
      <AppText maxFontSizeMultiplier={MAX_TEXT} variant="callout" style={styles.figure}>
        {title}
      </AppText>
      <AppText maxFontSizeMultiplier={MAX_TEXT} variant="caption" muted style={styles.featureBody}>
        {body}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: spacing.lg, gap: spacing.md },
  hero: { flex: 1, borderRadius: radius.lg, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: brand.night[0] },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, padding: spacing.lg },
  heroText: { flex: 1, gap: 2 },
  heroTitle: { color: '#FFFFFF' },
  heroBody: { color: '#FFFFFFD9' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: '#0E1A3399',
  },
  chipDot: { width: 8, height: 8, borderRadius: 4 },
  pair: { flexDirection: 'row', gap: spacing.md },
  half: { flex: 1, minHeight: 148 },
  figure: { fontWeight: '700' },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 20 },
  lineText: { flex: 1 },
  centered: { textAlign: 'center' },
  rings: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  ringLabels: { flex: 1, gap: spacing.xs },
  ringName: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  feature: { flex: 1, borderRadius: radius.lg, borderCurve: 'continuous', padding: spacing.md + 2, gap: spacing.xs },
  featureIcon: { width: 32, height: 32, borderRadius: 10, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  featureBody: { fontWeight: '400' },
});
