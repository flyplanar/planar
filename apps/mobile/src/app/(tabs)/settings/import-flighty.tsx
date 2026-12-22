import { useTranslation } from 'react-i18next';
import { ImportGuide } from '@/components/logbook/import-guide';

/** Sheet explaining how to get the CSV out of Flighty, then picking it. */
export default function ImportFlightyScreen() {
  const { t } = useTranslation();
  return (
    <ImportGuide
      intro={t('settings.flightyIntro')}
      steps={[t('settings.flightyStep1'), t('settings.flightyStep2'), t('settings.flightyStep3'), t('settings.flightyStep4')]}
      pickLabel={t('settings.flightyPick')}
    />
  );
}
