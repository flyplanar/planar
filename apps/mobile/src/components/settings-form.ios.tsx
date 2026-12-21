import { Button, Form, Host, LabeledContent, Picker, Section, Text, Toggle } from '@expo/ui/swift-ui';
import { router } from 'expo-router';
import { font, pickerStyle, tag } from '@expo/ui/swift-ui/modifiers';
import Constants from 'expo-constants';
import { useTranslation } from 'react-i18next';
import { ALTITUDE_UNITS, SPEED_UNITS, VERTICAL_SPEED_UNITS, type AltitudeUnit, type SpeedUnit, type VerticalSpeedUnit } from '@planar/shared';
import { useSettings } from '@/settings/store';
import { syncBackgroundTasks } from '@/packs/background';
import type { SettingsFormProps } from './settings-form.types';

export type { DataStatus } from './settings-form.types';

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

  return (
    <Host style={{ flex: 1 }}>
      <Form>
        <Section title={t('settings.units')}>
          <Picker<SpeedUnit>
            label={t('settings.speed')}
            selection={speedUnit}
            onSelectionChange={setSpeedUnit}
            modifiers={[pickerStyle('segmented')]}
          >
            {SPEED_UNITS.map((u) => (
              <Text key={u} modifiers={[tag(u)]}>
                {t(`units.${u}`)}
              </Text>
            ))}
          </Picker>
          <Picker<AltitudeUnit>
            label={t('settings.altitude')}
            selection={altitudeUnit}
            onSelectionChange={setAltitudeUnit}
            modifiers={[pickerStyle('segmented')]}
          >
            {ALTITUDE_UNITS.map((u) => (
              <Text key={u} modifiers={[tag(u)]}>
                {t(`units.${u}`)}
              </Text>
            ))}
          </Picker>
          <Picker<VerticalSpeedUnit>
            label={t('inflight.verticalSpeed')}
            selection={verticalSpeedUnit}
            onSelectionChange={setVerticalSpeedUnit}
            modifiers={[pickerStyle('segmented')]}
          >
            {VERTICAL_SPEED_UNITS.map((u) => (
              <Text key={u} modifiers={[tag(u)]}>
                {t(`units.${u}`)}
              </Text>
            ))}
          </Picker>
        </Section>
        <Section title={t('settings.data')}>
          <LabeledContent label={t('settings.airports')}>
            <Text>{n(status.airports)}</Text>
          </LabeledContent>
          <LabeledContent label={t('settings.runways')}>
            <Text>{n(status.runways)}</Text>
          </LabeledContent>
          <LabeledContent label={t('settings.map')}>
            <Text>{status.mapReady ? t('settings.mapReady') : t('settings.mapPending')}</Text>
          </LabeledContent>
          <Button label={t('settings.packs')} onPress={() => router.push('/settings/packs')} />
          <Button label={t('settings.status')} onPress={() => router.push('/settings/status')} />
        </Section>
        <Section
          title={t('settings.tracking')}
          footer={<Text modifiers={[font({ textStyle: 'footnote' })]}>{t('settings.adaptiveSamplingHint')}</Text>}
        >
          <Toggle label={t('settings.adaptiveSampling')} isOn={adaptiveSampling} onIsOnChange={setAdaptiveSampling} />
        </Section>
        <Section
          title={t('settings.advanced')}
          footer={
            <Text modifiers={[font({ textStyle: 'footnote' })]}>
              {t('settings.recordRawHint')}{'\n'}{t('settings.widgetBackgroundUpdatesHint')}
            </Text>
          }
        >
          <Toggle label={t('settings.recordRaw')} isOn={recordRaw} onIsOnChange={setRecordRaw} />
          <Toggle
            label={t('settings.widgetBackgroundUpdates')}
            isOn={widgetBackgroundUpdates}
            onIsOnChange={(on) => {
              setWidgetBackgroundUpdates(on);
              void syncBackgroundTasks(autoPrepare, on);
            }}
          />
        </Section>
        <Section title={t('settings.about')} footer={<Text modifiers={[font({ textStyle: 'footnote' })]}>{t('settings.credits')}</Text>}>
          <LabeledContent label={t('settings.version')}>
            <Text>{Constants.expoConfig?.version ?? '—'}</Text>
          </LabeledContent>
          <Text modifiers={[font({ textStyle: 'footnote' })]}>{t('settings.disclaimer')}</Text>
          <Button label={t('settings.creditsTitle')} onPress={() => router.push('/settings/credits')} />
          <Button label={t('settings.privacyTitle')} onPress={() => router.push('/settings/privacy')} />
        </Section>
      </Form>
    </Host>
  );
}
