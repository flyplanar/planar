import { useTranslation } from 'react-i18next';
import { ALTITUDE_UNITS, SPEED_UNITS, VERTICAL_SPEED_UNITS, type AltitudeUnit, type SpeedUnit, type VerticalSpeedUnit } from '@planar/shared';
import { SettingsList, SettingsSection, SettingsSegmentedRow, SettingsToggleRow } from '@/components/kit/settings-list';
import { syncBackgroundTasks } from '@/packs/background';
import { useSettings } from '@/settings/store';
import { syncNextFlightWidget } from '@/widgets/sync';

type Unit = SpeedUnit | AltitudeUnit | VerticalSpeedUnit;

/** What the app shows and how: units, images and the home screen widget. */
export default function DisplayScreen() {
  const { t } = useTranslation();
  const {
    speedUnit,
    altitudeUnit,
    verticalSpeedUnit,
    setSpeedUnit,
    setAltitudeUnit,
    setVerticalSpeedUnit,
    showAirlineLogos,
    setShowAirlineLogos,
    showAircraftPhotos,
    setShowAircraftPhotos,
    autoPrepare,
    widgetBackgroundUpdates,
    setWidgetBackgroundUpdates,
  } = useSettings();
  const options = <T extends Unit>(units: readonly T[]) => units.map((u) => ({ value: u, label: t(`units.${u as Unit}`) }));

  return (
    <SettingsList>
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

      <SettingsSection title={t('settings.images')} footer={t('settings.aircraftPhotosHint')}>
        <SettingsToggleRow
          label={t('settings.airlineLogos')}
          value={showAirlineLogos}
          onChange={(on) => {
            setShowAirlineLogos(on);
            void syncNextFlightWidget();
          }}
        />
        <SettingsToggleRow label={t('settings.aircraftPhotos')} value={showAircraftPhotos} onChange={setShowAircraftPhotos} />
      </SettingsSection>

      <SettingsSection title={t('settings.widget')} footer={t('settings.widgetBackgroundUpdatesHint')}>
        <SettingsToggleRow
          label={t('settings.widgetBackgroundUpdates')}
          value={widgetBackgroundUpdates}
          onChange={(on) => {
            setWidgetBackgroundUpdates(on);
            void syncBackgroundTasks(autoPrepare, on);
          }}
        />
      </SettingsSection>
    </SettingsList>
  );
}
