import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';
import {
  SettingsButtonRow,
  SettingsInfoRow,
  SettingsList,
  SettingsMessageRow,
  SettingsProgressRow,
  SettingsSection,
  SETTINGS_ICONS,
  SettingsValueRow,
} from '@/components/kit/settings-list';
import { formatMegabytes } from '@/components/format';
import { getDataSummary, resetData, TrackingActiveError, TrackingStateUnavailableError, type ResetScope } from '@/data-reset';
import { shareAllData } from '@/logbook/export';

type DataSummary = Awaited<ReturnType<typeof getDataSummary>>;
type Message = { tone: 'success' | 'warning'; text: string } | null;

export default function DataScreen() {
  const { t, i18n } = useTranslation();
  const [summary, setSummary] = useState<DataSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'export' | ResetScope | null>(null);
  const [message, setMessage] = useState<Message>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setSummary(await getDataSummary());
      return true;
    } catch {
      setSummary(null);
      return false;
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void refresh().then((ok) => {
        if (!ok) setMessage({ tone: 'warning', text: t('myData.loadingError') });
      });
    }, [refresh, t]),
  );

  const number = (value: number) => new Intl.NumberFormat(i18n.language).format(value);

  const exportData = async () => {
    setMessage(null);
    setBusy('export');
    try {
      await shareAllData(t('myData.exportTitle'));
    } catch {
      setMessage({ tone: 'warning', text: t('myData.exportError') });
    } finally {
      setBusy(null);
    }
  };

  const runReset = async (scope: ResetScope) => {
    setMessage(null);
    setBusy(scope);
    try {
      const { failures } = await resetData(scope);
      const summaryLoaded = await refresh();
      if (failures.length) {
        const steps = failures
          .map(({ step }) => t(`myData.stepLabels.${step}`, { defaultValue: step }))
          .join(', ');
        const text = t('myData.resetPartial', { steps });
        // After a full erase the introduction has already replaced this screen.
        if (scope === 'everything') Alert.alert(t('myData.confirmEverythingTitle').replace(/\s*\?$/, ''), text);
        else setMessage({ tone: 'warning', text });
      } else if (summaryLoaded) {
        setMessage({ tone: 'success', text: t('myData.resetSuccess') });
      } else {
        setMessage({ tone: 'warning', text: t('myData.loadingError') });
      }
    } catch (error) {
      if (error instanceof TrackingActiveError || (error instanceof Error && error.name === 'TrackingActiveError')) {
        setMessage({ tone: 'warning', text: t('myData.trackingBlocked') });
      } else if (error instanceof TrackingStateUnavailableError || (error instanceof Error && error.name === 'TrackingStateUnavailableError')) {
        setMessage({ tone: 'warning', text: t('myData.trackingStateUnavailable') });
      } else {
        setMessage({ tone: 'warning', text: t('myData.resetError') });
      }
    } finally {
      setBusy(null);
    }
  };

  const confirm = (scope: Exclude<ResetScope, 'everything'>) => {
    const maps = scope === 'offline-maps';
    Alert.alert(
      t(maps ? 'myData.confirmMapsTitle' : 'myData.confirmFlightsTitle'),
      t(maps ? 'myData.confirmMapsBody' : 'myData.confirmFlightsBody'),
      [
        { text: t('myData.cancel'), style: 'cancel' },
        { text: t('myData.confirm'), style: 'destructive', onPress: () => void runReset(scope) },
      ],
    );
  };

  const confirmEverything = () =>
    Alert.alert(t('myData.confirmEverythingTitle'), t('myData.confirmEverythingBody'), [
      { text: t('myData.cancel'), style: 'cancel' },
      {
        text: t('myData.continue'),
        style: 'destructive',
        onPress: () =>
          Alert.alert(t('myData.confirmEverythingAgainTitle'), t('myData.confirmEverythingAgainBody'), [
            { text: t('myData.cancel'), style: 'cancel' },
            { text: t('myData.eraseEverything'), style: 'destructive', onPress: () => void runReset('everything') },
          ]),
      },
    ]);

  return (
    <SettingsList>
      <SettingsSection>
        <SettingsInfoRow icon={SETTINGS_ICONS.storage} title={t('myData.storedTitle')} body={t('myData.intro')} />
        {loading ? <SettingsProgressRow /> : null}
        {summary ? (
          <>
            <SettingsValueRow label={t('myData.flights')} value={number(summary.flights)} />
            <SettingsValueRow label={t('myData.tracks')} value={number(summary.tracks)} />
            <SettingsValueRow label={t('myData.offlineMaps')} value={formatMegabytes(summary.offlineMapBytes, i18n.language)} />
            <SettingsValueRow label={t('myData.providerKeys')} value={number(summary.providerKeyCount)} />
          </>
        ) : null}
      </SettingsSection>

      <SettingsSection title={t('myData.exportTitle')} footer={t('myData.exportBody')}>
        <SettingsButtonRow
          label={t('myData.export')}
          busyLabel={busy === 'export' ? t('myData.exportTitle') : null}
          disabled={busy !== null}
          onPress={() => void exportData()}
        />
      </SettingsSection>

      <SettingsSection title={t('myData.deleteTitle')}>
        <SettingsButtonRow
          label={t('myData.deleteMaps')}
          busyLabel={busy === 'offline-maps' ? t('myData.deleteMaps') : null}
          disabled={busy !== null}
          onPress={() => confirm('offline-maps')}
        />
        <SettingsButtonRow
          label={t('myData.deleteFlights')}
          busyLabel={busy === 'flights-and-tracks' ? t('myData.deleteFlights') : null}
          disabled={busy !== null}
          onPress={() => confirm('flights-and-tracks')}
        />
        <SettingsButtonRow
          label={t('myData.deleteEverything')}
          destructive
          disabled={busy !== null}
          onPress={confirmEverything}
          busyLabel={busy === 'everything' ? t('myData.deleteEverything') : null}
        />
      </SettingsSection>

      {message ? (
        <SettingsSection>
          <SettingsMessageRow tone={message.tone} text={message.text} />
        </SettingsSection>
      ) : null}
    </SettingsList>
  );
}
