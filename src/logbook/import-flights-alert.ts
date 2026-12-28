import type { TFunction } from 'i18next';
import { Alert } from 'react-native';
import { importFlightHistory } from './flight-history';

/** Pick a flight diary file, import it and say how it went. Resolves true once flights were read. */
export async function importFlightsWithAlert(t: TFunction): Promise<boolean> {
  const result = await importFlightHistory();
  if (result.kind === 'error') Alert.alert(t('logbook.importFlightsError'), result.message);
  else if (result.kind === 'ok') {
    Alert.alert(
      result.imported ? t('logbook.importFlightsSuccess', { count: result.imported }) : t('logbook.importFlightsEmpty'),
      result.skipped ? t('settings.importSkipped', { count: result.skipped }) : undefined,
    );
  }
  return result.kind === 'ok';
}
