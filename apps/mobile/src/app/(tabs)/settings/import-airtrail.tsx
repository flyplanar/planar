import { useTranslation } from 'react-i18next';
import { ImportGuide } from '@/components/logbook/import-guide';

/** Sheet explaining how to export the flights of an AirTrail server, then picking the file. */
export default function ImportAirTrailScreen() {
  const { t } = useTranslation();
  return (
    <ImportGuide
      intro={t('settings.airtrailIntro')}
      steps={[t('settings.airtrailStep1'), t('settings.airtrailStep2'), t('settings.airtrailStep3')]}
      pickLabel={t('settings.airtrailPick')}
    />
  );
}
