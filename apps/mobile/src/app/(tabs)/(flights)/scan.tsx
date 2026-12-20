import { looksLikeBoardingPass } from '@planar/shared';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, View } from 'react-native';
import { BOARDING_PASS_BARCODES } from '@/boarding/import';
import { handOffPass } from '@/boarding/store';
import { AppText, PrimaryButton } from '@/components/ui';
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
      <View style={[styles.fill, styles.center]}>
        <AppText style={styles.text}>{t('scan.permission')}</AppText>
        <PrimaryButton
          label={permission.canAskAgain ? t('scan.allow') : t('scan.openSettings')}
          onPress={() => void (permission.canAskAgain ? requestPermission() : Linking.openSettings())}
        />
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
        <View style={[styles.frame, { borderColor: colors.accentText }]} />
        <AppText style={[styles.hint, { color: colors.accentText }]}>{t('scan.hint')}</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: 'black' },
  center: { alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.lg, backgroundColor: undefined },
  text: { textAlign: 'center' },
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', gap: spacing.lg },
  frame: { width: '80%', aspectRatio: 1.6, borderWidth: 2, borderRadius: radius.md },
  hint: { textAlign: 'center', paddingHorizontal: spacing.xl },
});
