import { Platform } from 'react-native';
import { t } from '@/i18n';
import { EMPTY_NEXT_FLIGHT } from './next-flight.types';

/** Remove flight details stored by the home-screen widget. */
export async function clearNextFlightWidget(): Promise<void> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;
  const empty = { ...EMPTY_NEXT_FLIGHT, emptyTitle: t('widgets.emptyTitle'), emptyHint: t('widgets.emptyHint') };
  if (Platform.OS === 'android') {
    const { default: NextFlight } = await import('./next-flight.android');
    NextFlight.updateSnapshot(empty);
  } else {
    const { default: NextFlight } = await import('./next-flight');
    NextFlight.updateTimeline([{ date: new Date(), props: empty }]);
    const { clearSharedAirlineLogos } = await import('./airline-logos');
    clearSharedAirlineLogos();
  }
}
