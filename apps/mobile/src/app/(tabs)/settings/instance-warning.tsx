import { router } from 'expo-router';
import type { SFSymbol } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { Glyph } from '@/components/flights/glyph';
import { GroupRow, InsetGroup } from '@/components/flights/inset-group';
import { answerRisk, currentRisk, type InstanceRisk } from '@/instance/risk';
import { AppText, PrimaryButton } from '@/components/ui';
import { brand } from '@/theme/brand';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const PROBLEMS = {
  'unknown-authority': 'instance.warning.unknownAuthority',
  expired: 'instance.warning.expired',
  'other-address': 'instance.warning.otherAddress',
} as const;

/** Sheet shown before the app talks to a server over HTTP, or with a certificate the system refuses. */
export default function InstanceWarningScreen() {
  const [risk] = useState(currentRisk);
  const accepted = useRef(false);
  // Swiped away or closed by its button: either way the question gets one answer.
  useEffect(() => () => answerRisk(accepted.current), []);
  if (!risk) return null;
  return (
    <Warning
      risk={risk}
      onClose={(answer) => {
        accepted.current = answer;
        router.back();
      }}
    />
  );
}

function Warning({ risk, onClose }: { risk: InstanceRisk; onClose: (accepted: boolean) => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const http = risk.kind === 'http';
  /** Where going on is probably a mistake, the safe way out is the big button. */
  const alarming = http ? !risk.nearby : risk.changed;
  const title = t(http ? 'instance.warning.httpTitle' : risk.changed ? 'instance.warning.changedTitle' : 'instance.warning.certificateTitle');
  const body = http
    ? t(risk.nearby ? 'instance.warning.httpNearby' : 'instance.warning.httpPublic', { host: risk.host })
    : t(risk.changed ? 'instance.warning.changed' : PROBLEMS[risk.certificate.problem], { host: risk.host });
  const icon: SFSymbol = http ? 'lock.open.fill' : 'exclamationmark.shield.fill';
  const cancel = t('settings.cancel');
  const accept = t(alarming ? 'instance.warning.acceptAnyway' : http ? 'instance.warning.acceptHttp' : 'instance.warning.acceptCertificate');

  return (
    <View style={styles.content}>
      <View style={[styles.icon, { backgroundColor: alarming ? colors.danger : brand.sunset[0] }]}>
        <Glyph ios={icon} fallback="!" size={28} color="#FFFFFF" />
      </View>
      <View style={styles.text}>
        <AppText variant="title" accessibilityRole="header" style={styles.centered}>
          {title}
        </AppText>
        <AppText muted style={styles.centered}>
          {body}
        </AppText>
      </View>
      {http ? (
        <InsetGroup>
          <GroupRow icon="checkmark.shield" fallback="✓" label={t('instance.warning.httpVpn')} />
          <GroupRow icon="wifi.exclamationmark" fallback="!" label={t('instance.warning.httpWifi')} />
          <GroupRow icon="lock" fallback="•" label={t('instance.warning.httpBetter')} last />
        </InsetGroup>
      ) : (
        <>
          <View style={[styles.certificate, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {risk.certificate.name ? <Detail label={t('instance.warning.name')} value={risk.certificate.name} /> : null}
            <Detail label={t('instance.warning.fingerprint')} value={spaced(risk.certificate.fingerprint)} tabular />
          </View>
          <InsetGroup>
            <GroupRow icon="equal.circle" fallback="=" label={t('instance.warning.compare')} />
            <GroupRow icon="checkmark.shield" fallback="✓" label={t('instance.warning.onlyThis')} />
            <GroupRow icon="safari" fallback="•" label={t('instance.warning.safari')} last />
          </InsetGroup>
        </>
      )}
      <View style={styles.buttons}>
        <PrimaryButton label={alarming ? cancel : accept} onPress={() => onClose(!alarming)} />
        <Pressable accessibilityRole="button" accessibilityLabel={alarming ? accept : cancel} onPress={() => onClose(alarming)} style={styles.secondary}>
          <AppText variant="headline" style={{ color: alarming ? colors.danger : colors.accent }}>
            {alarming ? accept : cancel}
          </AppText>
        </Pressable>
      </View>
    </View>
  );
}

/** Four by four, the way it is easiest to compare by eye. */
const spaced = (fingerprint: string) => fingerprint.toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');

function Detail({ label, value, tabular }: { label: string; value: string; tabular?: boolean }) {
  return (
    <View accessible style={styles.detail}>
      <AppText variant="caption" muted>
        {label}
      </AppText>
      <AppText variant="callout" selectable style={tabular && styles.tabular}>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.xxl, paddingBottom: spacing.lg, gap: spacing.lg },
  icon: { width: 60, height: 60, borderRadius: 18, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  text: { gap: spacing.sm },
  centered: { textAlign: 'center' },
  certificate: { borderRadius: radius.md, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, padding: spacing.md, gap: spacing.md },
  detail: { gap: 2 },
  tabular: { fontVariant: ['tabular-nums'] },
  buttons: { gap: spacing.xs },
  secondary: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
