// Settings home. Platform look comes from the settings kit: SwiftUI on iOS, React Native views elsewhere.
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';
import { ALTITUDE_UNITS, SPEED_UNITS, VERTICAL_SPEED_UNITS, type AltitudeUnit, type SpeedUnit, type VerticalSpeedUnit } from '@planar/shared';
import {
  SETTINGS_ICONS,
  SettingsList,
  SettingsNavRow,
  SettingsSection,
  SettingsSegmentedRow,
  SettingsToggleRow,
  SettingsValueRow,
} from '@/components/kit/settings-list';
import { importFlightHistory } from '@/logbook/flight-history';
import { syncBackgroundTasks } from '@/packs/background';
import { useSettings } from '@/settings/store';
import type { SettingsFormProps } from './settings-form.types';

export type { DataStatus } from './settings-form.types';

type Unit = SpeedUnit | AltitudeUnit | VerticalSpeedUnit;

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
  } = useSettings();
  const n = (v: number | null) => (v === null ? '…' : v.toLocaleString(i18n.language));
  // Every diary format is detected from the file itself; the Flighty row just says where to start.
  const importFlights = async () => {
    const result = await importFlightHistory();
    if (result.kind === 'error') Alert.alert(t('logbook.importFlightsError'), result.message);
    else if (result.kind === 'ok') {
      Alert.alert(
        result.imported ? t('logbook.importFlightsSuccess', { count: result.imported }) : t('logbook.importFlightsEmpty'),
        result.skipped ? t('settings.importSkipped', { count: result.skipped }) : undefined,
      );
    }
  };
  const options = <T extends Unit>(units: readonly T[]) => units.map((u) => ({ value: u, label: t(`units.${u as Unit}`) }));

  return (
    <SettingsList>
      <SettingsSection>
        <SettingsNavRow title={t('settings.packs')} icon={SETTINGS_ICONS.maps} onPress={() => router.push('/settings/packs')} />
        <SettingsNavRow title={t('settings.status')} icon={SETTINGS_ICONS.status} onPress={() => router.push('/settings/status')} />
      </SettingsSection>

      <SettingsSection title={t('settings.import')} footer={t('settings.importHint')}>
        <SettingsNavRow title={t('settings.importFlighty')} icon={SETTINGS_ICONS.flighty} onPress={() => void importFlights()} />
        <SettingsNavRow title={t('settings.importOther')} icon={SETTINGS_ICONS.importFile} onPress={() => void importFlights()} />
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

      <SettingsSection title={t('settings.data')}>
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
        <SettingsNavRow title={t('settings.privacyTitle')} icon={SETTINGS_ICONS.privacy} onPress={() => router.push('/settings/privacy')} />
      </SettingsSection>

      <SettingsSection title={t('settings.about')} footer={`${t('settings.disclaimer')}\n\n${t('settings.credits')}`}>
        <SettingsValueRow label={t('settings.version')} value={Constants.expoConfig?.version ?? '—'} />
      </SettingsSection>
    </SettingsList>
  );
}
