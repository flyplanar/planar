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
import { SheetHeaderActions } from '@/components/kit/add-flight-sheet';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

export default function ScanScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const done = useRef(false);
  const header = <SheetHeaderActions cancelLabel={t('scan.cancel')} />;

  if (!permission) {
    return (
      <>
        {header}
        <View style={[styles.fill, { backgroundColor: colors.background }]} />
      </>
    );
  }

  if (!permission.granted) {
    return (
      <>
        {header}
        <View style={[styles.fill, styles.permission, { backgroundColor: colors.background }]}>
          <Glyph ios="camera.viewfinder" fallback="▦" size={48} color={colors.textMuted} />
          <AppText variant="callout" muted accessibilityRole="header" style={styles.permissionText}>
            {t('scan.permission')}
          </AppText>
          <PrimaryButton
            label={permission.canAskAgain ? t('scan.allow') : t('scan.openSettings')}
            onPress={() => void (permission.canAskAgain ? requestPermission() : Linking.openSettings())}
            style={styles.permissionAction}
          />
        </View>
      </>
    );
  }

  return (
    <>
      {header}
      <View style={[styles.fill, styles.camera]}>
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
        <View style={styles.overlay} pointerEvents="box-none">
          <View style={styles.frame} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
          <View style={styles.hint}>
            <AppText variant="callout" style={styles.hintText}>
              {t('scan.hint')}
            </AppText>
          </View>
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  camera: { backgroundColor: 'black' },
  permission: { alignItems: 'center', justifyContent: 'center', gap: spacing.lg, padding: spacing.xl },
  permissionText: { textAlign: 'center', maxWidth: 360 },
  permissionAction: { maxWidth: 360, width: '100%', marginTop: spacing.sm },
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', gap: spacing.xl, padding: spacing.xl },
  frame: {
    width: '86%',
    maxWidth: 460,
    aspectRatio: 1.6,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.9)',
    borderRadius: radius.lg,
  },
  hint: {
    maxWidth: 420,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  hintText: { color: '#FFFFFF', textAlign: 'center' },
});
