import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, useWindowDimensions } from 'react-native';
import { QrCode } from '@/components/qr-code';
import { AppText, PrimaryButton } from '@/components/ui';
import { scannableLink } from '@/friends/protocol';
import { sendInvitation } from '@/friends/share-link';
import { spacing } from '@/theme/tokens';

const LARGEST = 280;

/** The link of an invitation: a code to scan when the friend is there, and a button to send it otherwise. */
export function InvitationLink({ link, name }: { link: string; name: string }) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      <AppText style={styles.center}>{t('friends.scan', { name })}</AppText>
      <QrCode value={scannableLink(link)} size={Math.min(LARGEST, width - 2 * spacing.xxl)} accessibilityLabel={t('friends.scanA11y', { name })} />
      <PrimaryButton label={t('friends.sendLink')} onPress={() => void sendInvitation(link, t)} style={styles.button} />
      <AppText variant="caption" muted style={styles.center}>
        {t('friends.linkOnce', { name })}
      </AppText>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { alignItems: 'center', padding: spacing.lg, gap: spacing.lg },
  center: { textAlign: 'center' },
  button: { alignSelf: 'stretch' },
});
