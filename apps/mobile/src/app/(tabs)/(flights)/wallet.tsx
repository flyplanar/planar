import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';
import { importFromWalletPass } from '@/boarding/import';
import { handOffPass } from '@/boarding/store';
import { FileGuide } from '@/components/file-guide';

/** Sheet over "Add a flight": how to share a pass from Wallet, or open a .pkpass file. */
export default function WalletScreen() {
  const { t } = useTranslation();
  const pick = async () => {
    const result = await importFromWalletPass().catch(() => ({ kind: 'none' as const }));
    if (result.kind === 'canceled') return;
    if (result.kind === 'none') return Alert.alert(t('scan.sharedTitle'), t('scan.sharedNone'));
    router.back();
    handOffPass(result.text);
  };
  return (
    <FileGuide
      intro={t('scan.walletIntro')}
      steps={[t('scan.walletStep1'), t('scan.walletStep2'), t('scan.walletStep3')]}
      pickLabel={t('scan.walletPick')}
      onPick={() => void pick()}
      note={t('scan.walletNote')}
    />
  );
}
