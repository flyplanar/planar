// Android and fallback implementation (Jetpack Compose via @expo/ui). iOS: settings-form.ios.tsx.
import {
  Button,
  Column,
  Host,
  LazyColumn,
  ListItem,
  SegmentedButton,
  SingleChoiceSegmentedButtonRow,
  Switch,
  Text,
} from '@expo/ui/jetpack-compose';
import { router } from 'expo-router';
import { fillMaxWidth, padding } from '@expo/ui/jetpack-compose/modifiers';
import Constants from 'expo-constants';
import { useTranslation } from 'react-i18next';
import { ALTITUDE_UNITS, SPEED_UNITS, VERTICAL_SPEED_UNITS, type AltitudeUnit, type SpeedUnit, type VerticalSpeedUnit } from '@planar/shared';
import { useSettings } from '@/settings/store';
import { syncBackgroundTasks } from '@/packs/background';
import type { SettingsFormProps } from './settings-form.types';

export type { DataStatus } from './settings-form.types';

function Choice<T extends SpeedUnit | AltitudeUnit | VerticalSpeedUnit>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
}) {
  const { t } = useTranslation();
  return (
    <Column modifiers={[fillMaxWidth(), padding(16, 8, 16, 8)]}>
      <Text style={{ typography: 'labelLarge' }}>{label}</Text>
      <SingleChoiceSegmentedButtonRow modifiers={[fillMaxWidth()]}>
        {options.map((o) => (
          <SegmentedButton key={o} selected={o === value} onClick={() => onChange(o)}>
            <SegmentedButton.Label>
              <Text>{t(`units.${o as SpeedUnit | AltitudeUnit | VerticalSpeedUnit}`)}</Text>
            </SegmentedButton.Label>
          </SegmentedButton>
        ))}
      </SingleChoiceSegmentedButtonRow>
    </Column>
  );
}

function Row({ headline, supporting }: { headline: string; supporting: string }) {
  return (
    <ListItem>
      <ListItem.HeadlineContent>
        <Text>{headline}</Text>
      </ListItem.HeadlineContent>
      <ListItem.SupportingContent>
        <Text>{supporting}</Text>
      </ListItem.SupportingContent>
    </ListItem>
  );
}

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
      <LazyColumn>
        <Text style={{ typography: 'titleSmall' }} modifiers={[padding(16, 16, 16, 0)]}>
          {t('settings.units')}
        </Text>
        <Choice label={t('settings.speed')} options={SPEED_UNITS} value={speedUnit} onChange={setSpeedUnit} />
        <Choice label={t('settings.altitude')} options={ALTITUDE_UNITS} value={altitudeUnit} onChange={setAltitudeUnit} />
        <Choice label={t('inflight.verticalSpeed')} options={VERTICAL_SPEED_UNITS} value={verticalSpeedUnit} onChange={setVerticalSpeedUnit} />
        <Text style={{ typography: 'titleSmall' }} modifiers={[padding(16, 16, 16, 0)]}>
          {t('settings.data')}
        </Text>
        <Row headline={t('settings.airports')} supporting={n(status.airports)} />
        <Row headline={t('settings.runways')} supporting={n(status.runways)} />
        <Row headline={t('settings.map')} supporting={status.mapReady ? t('settings.mapReady') : t('settings.mapPending')} />
        <Button onClick={() => router.push('/settings/packs')} modifiers={[padding(16, 8, 16, 8)]}>
          <Text>{t('settings.packs')}</Text>
        </Button>
        <Button onClick={() => router.push('/settings/status')} modifiers={[padding(16, 8, 16, 8)]}>
          <Text>{t('settings.status')}</Text>
        </Button>
        <Text style={{ typography: 'titleSmall' }} modifiers={[padding(16, 16, 16, 0)]}>
          {t('settings.tracking')}
        </Text>
        <ListItem>
          <ListItem.HeadlineContent>
            <Text>{t('settings.adaptiveSampling')}</Text>
          </ListItem.HeadlineContent>
          <ListItem.SupportingContent>
            <Text>{t('settings.adaptiveSamplingHint')}</Text>
          </ListItem.SupportingContent>
          <ListItem.TrailingContent>
            <Switch value={adaptiveSampling} onCheckedChange={setAdaptiveSampling} />
          </ListItem.TrailingContent>
        </ListItem>
        <Text style={{ typography: 'titleSmall' }} modifiers={[padding(16, 16, 16, 0)]}>
          {t('settings.advanced')}
        </Text>
        <ListItem>
          <ListItem.HeadlineContent>
            <Text>{t('settings.recordRaw')}</Text>
          </ListItem.HeadlineContent>
          <ListItem.SupportingContent>
            <Text>{t('settings.recordRawHint')}</Text>
          </ListItem.SupportingContent>
          <ListItem.TrailingContent>
            <Switch value={recordRaw} onCheckedChange={setRecordRaw} />
          </ListItem.TrailingContent>
        </ListItem>
        <ListItem>
          <ListItem.HeadlineContent>
            <Text>{t('settings.widgetBackgroundUpdates')}</Text>
          </ListItem.HeadlineContent>
          <ListItem.SupportingContent>
            <Text>{t('settings.widgetBackgroundUpdatesHint')}</Text>
          </ListItem.SupportingContent>
          <ListItem.TrailingContent>
            <Switch
              value={widgetBackgroundUpdates}
              onCheckedChange={(on) => {
                setWidgetBackgroundUpdates(on);
                void syncBackgroundTasks(autoPrepare, on);
              }}
            />
          </ListItem.TrailingContent>
        </ListItem>
        <Text style={{ typography: 'titleSmall' }} modifiers={[padding(16, 16, 16, 0)]}>
          {t('settings.about')}
        </Text>
        <Row headline={t('settings.version')} supporting={Constants.expoConfig?.version ?? '—'} />
        <Text style={{ typography: 'bodySmall' }} modifiers={[padding(16, 8, 16, 8)]}>
          {t('settings.disclaimer')}
        </Text>
        <Button onClick={() => router.push('/settings/credits')} modifiers={[padding(16, 8, 16, 8)]}>
          <Text>{t('settings.creditsTitle')}</Text>
        </Button>
        <Button onClick={() => router.push('/settings/privacy')} modifiers={[padding(16, 8, 16, 8)]}>
          <Text>{t('settings.privacyTitle')}</Text>
        </Button>
        <Text style={{ typography: 'bodySmall' }} modifiers={[padding(16, 8, 16, 24)]}>
          {t('settings.credits')}
        </Text>
      </LazyColumn>
    </Host>
  );
}
