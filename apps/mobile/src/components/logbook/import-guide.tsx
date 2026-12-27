import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { FileGuide } from '@/components/file-guide';
import { importFlightsWithAlert } from '@/logbook/import-flights-alert';

interface ImportGuideProps {
  intro: string;
  /** How to get the file out of the other app, four steps at most. */
  steps: readonly string[];
  pickLabel: string;
}

/** Content of the sheets that explain how to export flights from another app, then pick the file. */
export function ImportGuide(props: ImportGuideProps) {
  const { t } = useTranslation();
  const pick = async () => {
    if (await importFlightsWithAlert(t)) router.back();
  };
  return <FileGuide {...props} onPick={() => void pick()} note={t('settings.importPrivacy')} />;
}
