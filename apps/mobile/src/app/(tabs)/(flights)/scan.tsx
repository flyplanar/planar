import { looksLikeBoardingPass } from '@planar/shared';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, View } from 'react-native';
import { BOARDING_PASS_BARCODES } from '@/boarding/import';
import { handOffPass } from '@/boarding/store';
import { AppText, PrimaryButton } from '@/components/ui';
import { Glyph } from '@/components/flights/glyph';
import { withAlpha } from '@/components/flights/flight-meta';
import { brand } from '@/theme/brand';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

export default function ScanScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const done = useRef(false);

  if (!permission) return <View style={styles.fill} />;
  if (!permission.granted) {
    return (
      <View style={[styles.fill, styles.permissionScreen, { backgroundColor: colors.background }]}>
        <View style={[styles.permissionCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.permissionIcon, { backgroundColor: colors.surfaceMuted }]}>
            <Glyph ios="barcode.viewfinder" fallback="▦" size={28} color={colors.accent} />
          </View>
          <AppText variant="title" accessibilityRole="header" style={styles.text}>
            {t('scan.permission')}
          </AppText>
          <PrimaryButton
            label={permission.canAskAgain ? t('scan.allow') : t('scan.openSettings')}
            onPress={() => void (permission.canAskAgain ? requestPermission() : Linking.openSettings())}
            style={styles.permissionAction}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.fill}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: BOARDING_PASS_BARCODES }}
        onBarcodeScanned={({ data }) => {
          if (done.current || !looksLikeBoardingPass(data)) return;
          done.current = true;
          handOffPass(data);
          router.back();
        }}
      />
      <View style={styles.overlay} pointerEvents="none">
        <View style={styles.frame}>
          <View style={[styles.corner, styles.cornerTopLeft, { borderColor: colors.accent }]} />
          <View style={[styles.corner, styles.cornerTopRight, { borderColor: colors.accent }]} />
          <View style={[styles.corner, styles.cornerBottomLeft, { borderColor: colors.accent }]} />
          <View style={[styles.corner, styles.cornerBottomRight, { borderColor: colors.accent }]} />
        </View>
        <View style={[styles.hintCard, { borderColor: 'rgba(255,255,255,0.16)' }]}>
          <View style={[styles.hintMark, { backgroundColor: withAlpha(brand.lagoon[0], 0.18) }]}>
            <Glyph ios="viewfinder" fallback="⌗" size={20} color={brand.lagoon[0]} />
          </View>
          <AppText style={styles.hint}>{t('scan.hint')}</AppText>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: 'black' },
  permissionScreen: { alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  permissionCard: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    gap: spacing.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: spacing.xl,
  },
  permissionIcon: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md },
  permissionAction: { alignSelf: 'stretch' },
  text: { textAlign: 'center' },
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', gap: spacing.xl },
  frame: {
    width: '82%',
    maxWidth: 460,
    aspectRatio: 1.6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.68)',
    borderRadius: radius.lg,
    backgroundColor: 'rgba(7,11,20,0.08)',
  },
  corner: { position: 'absolute', width: 32, height: 32, borderWidth: 3 },
  cornerTopLeft: { top: -2, left: -2, borderRightWidth: 0, borderBottomWidth: 0, borderTopLeftRadius: radius.md },
  cornerTopRight: { top: -2, right: -2, borderLeftWidth: 0, borderBottomWidth: 0, borderTopRightRadius: radius.md },
  cornerBottomLeft: { bottom: -2, left: -2, borderRightWidth: 0, borderTopWidth: 0, borderBottomLeftRadius: radius.md },
  cornerBottomRight: { bottom: -2, right: -2, borderLeftWidth: 0, borderTopWidth: 0, borderBottomRightRadius: radius.md },
  hintCard: {
    maxWidth: '90%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: 'rgba(7,11,20,0.82)',
  },
  hintMark: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  hint: { flex: 1, color: '#FFFFFF' },
});
