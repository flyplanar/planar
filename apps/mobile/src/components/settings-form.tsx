// Settings home. Platform look comes from the settings kit: SwiftUI on iOS, React Native views elsewhere.
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Alert, Linking } from 'react-native';
import { ALTITUDE_UNITS, SPEED_UNITS, VERTICAL_SPEED_UNITS, type AltitudeUnit, type SpeedUnit, type VerticalSpeedUnit } from '@planar/shared';
import {
  SETTINGS_ICONS,
  SettingsButtonRow,
  SettingsList,
  SettingsNavRow,
  SettingsSection,
  SettingsSegmentedRow,
  SettingsToggleRow,
  SettingsValueRow,
} from '@/components/kit/settings-list';
import { importFlightsWithAlert } from '@/logbook/import-flights-alert';
import { syncBackgroundTasks } from '@/packs/background';
import { useSettings } from '@/settings/store';
import type { SettingsFormProps } from './settings-form.types';

export type { DataStatus } from './settings-form.types';

type Unit = SpeedUnit | AltitudeUnit | VerticalSpeedUnit;

const SUPPORT_EMAIL = 'app@metrixmedia.fr';

export function SettingsForm({ status }: SettingsFormProps) {
  const { t, i18n } = useTranslation();
  const {
    speedUnit,
    altitudeUnit,
    verticalSpeedUnit,
    setSpeedUnit,
    setAltitudeUnit,
    setVerticalSpeedUnit,
    recordRaw,
    setRecordRaw,
    adaptiveSampling,
    setAdaptiveSampling,
    autoPrepare,
    widgetBackgroundUpdates,
    setWidgetBackgroundUpdates,
    showAirlineLogos,
    setOnboardingDone,
    setShowAirlineLogos,
    showAircraftPhotos,
    setShowAircraftPhotos,
  } = useSettings();
  const n = (v: number | null) => (v === null ? '…' : v.toLocaleString(i18n.language));
  const options = <T extends Unit>(units: readonly T[]) => units.map((u) => ({ value: u, label: t(`units.${u as Unit}`) }));

  const contactSupport = () => {
    const subject = encodeURIComponent(`Planar ${Constants.expoConfig?.version ?? ''}`.trim());
    // Without a mail account, show the address so it can be used elsewhere.
    Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${subject}`).catch(() =>
      Alert.alert(t('settings.supportTitle'), t('settings.supportAddress', { email: SUPPORT_EMAIL })),
    );
  };

  return (
    <SettingsList>
      <SettingsSection>
        <SettingsNavRow title={t('settings.packs')} icon={SETTINGS_ICONS.maps} onPress={() => router.push('/settings/packs')} />
        <SettingsNavRow title={t('settings.status')} icon={SETTINGS_ICONS.status} onPress={() => router.push('/settings/status')} />
      </SettingsSection>

      <SettingsSection title={t('settings.import')} footer={t('settings.importHint')}>
        <SettingsNavRow title={t('settings.importFlighty')} icon={SETTINGS_ICONS.flighty} onPress={() => router.push('/settings/import-flighty')} />
        <SettingsNavRow title={t('settings.importOther')} icon={SETTINGS_ICONS.importFile} onPress={() => void importFlightsWithAlert(t)} />
      </SettingsSection>

      <SettingsSection title={t('settings.units')}>
        <SettingsSegmentedRow label={t('settings.speed')} options={options(SPEED_UNITS)} value={speedUnit} onChange={setSpeedUnit} />
        <SettingsSegmentedRow label={t('settings.altitude')} options={options(ALTITUDE_UNITS)} value={altitudeUnit} onChange={setAltitudeUnit} />
        <SettingsSegmentedRow
          label={t('inflight.verticalSpeed')}
          options={options(VERTICAL_SPEED_UNITS)}
          value={verticalSpeedUnit}
          onChange={setVerticalSpeedUnit}
        />
      </SettingsSection>

      <SettingsSection title={t('settings.tracking')} footer={t('settings.adaptiveSamplingHint')}>
        <SettingsToggleRow label={t('settings.adaptiveSampling')} value={adaptiveSampling} onChange={setAdaptiveSampling} />
      </SettingsSection>

      <SettingsSection title={t('settings.photos')} footer={t('settings.aircraftPhotosHint')}>
        <SettingsToggleRow label={t('settings.aircraftPhotos')} value={showAircraftPhotos} onChange={setShowAircraftPhotos} />
      </SettingsSection>

      <SettingsSection title={t('settings.data')}>
        <SettingsToggleRow label={t('settings.airlineLogos')} value={showAirlineLogos} onChange={setShowAirlineLogos} />
        <SettingsValueRow label={t('settings.airports')} value={n(status.airports)} />
        <SettingsValueRow label={t('settings.runways')} value={n(status.runways)} />
        <SettingsValueRow label={t('settings.map')} value={status.mapReady ? t('settings.mapReady') : t('settings.mapPending')} />
      </SettingsSection>

      <SettingsSection
        title={t('settings.advanced')}
        footer={`${t('settings.recordRawHint')}\n\n${t('settings.widgetBackgroundUpdatesHint')}`}
      >
        <SettingsToggleRow label={t('settings.recordRaw')} value={recordRaw} onChange={setRecordRaw} />
        <SettingsToggleRow
          label={t('settings.widgetBackgroundUpdates')}
          value={widgetBackgroundUpdates}
          onChange={(on) => {
            setWidgetBackgroundUpdates(on);
            void syncBackgroundTasks(autoPrepare, on);
          }}
        />
      </SettingsSection>

      <SettingsSection>
        <SettingsNavRow title={t('settings.creditsTitle')} icon={SETTINGS_ICONS.credits} onPress={() => router.push('/settings/credits')} />
        <SettingsNavRow title={t('settings.myDataTitle')} icon={SETTINGS_ICONS.storage} onPress={() => router.push('/settings/data')} />
        <SettingsNavRow title={t('settings.privacyTitle')} icon={SETTINGS_ICONS.privacy} onPress={() => router.push('/settings/privacy')} />
        <SettingsNavRow title={t('settings.supportTitle')} icon={SETTINGS_ICONS.support} onPress={contactSupport} />
      </SettingsSection>

      <SettingsSection title={t('settings.about')} footer={`${t('settings.disclaimer')}\n\n${t('settings.credits')}`}>
        <SettingsButtonRow label={t('settings.replayIntro')} onPress={() => setOnboardingDone(false)} />
        <SettingsValueRow label={t('settings.version')} value={Constants.expoConfig?.version ?? '—'} />
      </SettingsSection>
    </SettingsList>
  );
}
