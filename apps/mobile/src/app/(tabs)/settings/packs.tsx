import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Platform } from 'react-native';
import { DEFAULT_DATA_BASE_URL, DEFAULT_OVERPASS_URL, publicHttpsEndpointOrNull } from '@planar/shared';
import { formatMegabytes } from '@/components/format';
import {
  SettingsButtonRow,
  SettingsDeletableRow,
  SettingsList,
  SettingsMessageRow,
  SettingsProgressRow,
  SettingsSection,
  SettingsTextFieldRow,
  SettingsToggleRow,
  SettingsValueRow,
} from '@/components/kit/settings-list';
import { getAirportStats } from '@/db/airports';
import { ensureOfflineMap } from '@/map/offline-assets';
import { syncReminders } from '@/notifications/reminders';
import { syncBackgroundTasks } from '@/packs/background';
import { deletePack, listDownloadedPacks, resetManifest, type PackListItem } from '@/packs/manager';
import { dataBaseUrl, fetchManifest, HttpError } from '@/packs/remote';
import { useSettings } from '@/settings/store';

type Message = { ok: boolean; text: string } | null;

export default function PacksScreen() {
  const { t, i18n } = useTranslation();
  const {
    dataBaseUrl: customUrl,
    setDataBaseUrl,
    overpassUrl: customOverpassUrl,
    setOverpassUrl,
    autoPrepare,
    setAutoPrepare,
    widgetBackgroundUpdates,
    wifiOnly,
    setWifiOnly,
  } = useSettings();
  const [packs, setPacks] = useState<PackListItem[] | null>(null);
  const [url, setUrl] = useState(customUrl ?? '');
  const [checking, setChecking] = useState(false);
  const [check, setCheck] = useState<Message>(null);
  const [overpassInput, setOverpassInput] = useState(customOverpassUrl ?? '');
  const [overpassMessage, setOverpassMessage] = useState<Message>(null);
  const [airports, setAirports] = useState<Awaited<ReturnType<typeof getAirportStats>> | null>(null);
  const [mapReady, setMapReady] = useState(false);
  useEffect(() => {
    getAirportStats().then(setAirports).catch(() => undefined);
    ensureOfflineMap().then(() => setMapReady(true)).catch(() => undefined);
  }, []);
  const count = (v: number | undefined) => (v === undefined ? '…' : v.toLocaleString(i18n.language));
  const mb = (b: number) => formatMegabytes(b, i18n.language);

  const reload = useCallback(() => {
    void listDownloadedPacks().then(setPacks);
  }, []);
  useFocusEffect(reload);

  const packTitle = (p: PackListItem) => {
    switch (p.kind) {
      case 'world':
        return t('settings.worldPack');
      case 'terrain':
        return p.route ? t('settings.terrainFor', { route: p.route }) : t('settings.orphanPack');
      case 'poi':
        return p.route ? t('settings.poisFor', { route: p.route }) : t('settings.orphanPack');
      case 'airport':
        return t('settings.airportPlan', { code: p.id.slice('airport:'.length) });
      default:
        return p.route ? t('settings.corridorFor', { route: p.route }) : t('settings.orphanPack');
    }
  };

  const confirmDelete = (p: PackListItem) =>
    Alert.alert(t('settings.deletePackConfirm'), packTitle(p), [
      { text: t('settings.cancel'), style: 'cancel' },
      { text: t('settings.deletePack'), style: 'destructive', onPress: () => void deletePack(p).then(() => (reload(), syncReminders())) },
    ]);

  // Checks the address typed in the field, saved or not.
  const checkSource = async () => {
    setCheck(null);
    setChecking(true);
    try {
      const m = await fetchManifest(url.trim() || DEFAULT_DATA_BASE_URL);
      setCheck({ ok: true, text: t('settings.dataSourceOk', { tag: m.tag, count: m.files.length }) });
    } catch (e) {
      setCheck({
        ok: false,
        text: e instanceof HttpError && e.status === 404 ? t('settings.dataSourceMissing') : t('settings.dataSourceError'),
      });
    } finally {
      setChecking(false);
    }
  };

  const saveDataSource = () => {
    if (url.trim() && !publicHttpsEndpointOrNull(url)) {
      setCheck({ ok: false, text: t('settings.overpassInvalid') });
      return;
    }
    setDataBaseUrl(url);
    resetManifest();
    setCheck({ ok: true, text: t('settings.overpassSaved') });
  };

  const saveOverpassSource = () => {
    const endpoint = overpassInput.trim();
    if (endpoint && !publicHttpsEndpointOrNull(endpoint)) {
      setOverpassMessage({ ok: false, text: t('settings.overpassInvalid') });
      return;
    }
    setOverpassUrl(endpoint || null);
    setOverpassMessage({ ok: true, text: t('settings.overpassSaved') });
  };

  const total = packs?.reduce((s, p) => s + p.bytes, 0) ?? 0;
  return (
    <SettingsList>
      <SettingsSection footer={t('settings.autoPrepareHint')}>
        <SettingsToggleRow
          label={t('settings.autoPrepare')}
          value={autoPrepare}
          onChange={(on) => {
            setAutoPrepare(on);
            void syncBackgroundTasks(on, widgetBackgroundUpdates);
          }}
        />
        {autoPrepare ? <SettingsToggleRow label={t('settings.wifiOnly')} value={wifiOnly} onChange={setWifiOnly} /> : null}
      </SettingsSection>

      <SettingsSection
        title={t('settings.packsDownloaded')}
        footer={packs && packs.length ? (Platform.OS === 'ios' ? t('settings.packsSwipeHint') : undefined) : t('settings.packsEmpty')}
      >
        {packs ? <SettingsValueRow label={t('settings.packsStorage')} value={mb(total)} /> : <SettingsProgressRow />}
        {packs?.map((p) => (
          <SettingsDeletableRow
            key={p.id}
            title={packTitle(p)}
            subtitle={p.data_tag}
            value={mb(p.bytes)}
            deleteLabel={t('settings.deletePack')}
            onDelete={() => confirmDelete(p)}
          />
        ))}
      </SettingsSection>

      <SettingsSection title={t('settings.packsIncluded')}>
        <SettingsValueRow label={t('settings.map')} value={mapReady ? t('settings.mapReady') : t('settings.mapPending')} />
        <SettingsValueRow label={t('settings.airports')} value={count(airports?.airports)} />
        <SettingsValueRow label={t('settings.runways')} value={count(airports?.runways)} />
      </SettingsSection>

      <SettingsSection title={t('settings.dataSource')} footer={t('settings.dataSourceHint')}>
        <SettingsTextFieldRow label={t('settings.dataSource')} value={url} onChange={setUrl} placeholder={dataBaseUrl()} keyboard="url" />
        <SettingsButtonRow
          label={t('settings.dataSourceCheck')}
          busyLabel={checking ? t('settings.statusChecking') : null}
          onPress={() => void checkSource()}
        />
        {check ? <SettingsMessageRow tone={check.ok ? 'success' : 'warning'} text={check.text} /> : null}
        <SettingsButtonRow
          label={t('settings.dataSourceSave')}
          onPress={saveDataSource}
        />
        <SettingsButtonRow
          label={t('settings.restoreDefault')}
          disabled={!url && !customUrl}
          onPress={() => {
            setUrl('');
            setDataBaseUrl(null);
            resetManifest();
            setCheck(null);
          }}
        />
      </SettingsSection>

      <SettingsSection title={t('settings.overpassEndpoint')} footer={t('settings.overpassHint')}>
        <SettingsTextFieldRow
          label={t('settings.overpassEndpoint')}
          value={overpassInput}
          onChange={(value) => {
            setOverpassInput(value);
            setOverpassMessage(null);
          }}
          placeholder={DEFAULT_OVERPASS_URL}
          keyboard="url"
        />
        {overpassMessage ? <SettingsMessageRow tone={overpassMessage.ok ? 'success' : 'warning'} text={overpassMessage.text} /> : null}
        <SettingsButtonRow label={t('settings.overpassSave')} onPress={saveOverpassSource} />
        <SettingsButtonRow
          label={t('settings.restoreDefault')}
          disabled={!overpassInput && !customOverpassUrl}
          onPress={() => {
            setOverpassInput('');
            setOverpassUrl(null);
            setOverpassMessage({ ok: true, text: t('settings.overpassSaved') });
          }}
        />
      </SettingsSection>
    </SettingsList>
  );
}
