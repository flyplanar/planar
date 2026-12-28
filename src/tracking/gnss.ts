import { addGnssListener } from '@planar/planar-sensors';
import { useTracking } from './store';

/** Starts the Android GNSS status feed. Other platforms expose no public satellite SNR API. */
export function acquireGnssMonitor(): () => void {
  const subscription = addGnssListener((reading) => {
    useTracking.setState({
      satellitesInView: reading.satellitesInView,
      satellitesUsedInFix: reading.satellitesUsedInFix,
      meanCn0DbHz: reading.meanCn0DbHz,
    });
  });
  return () => {
    subscription?.remove();
    useTracking.setState({ satellitesInView: null, satellitesUsedInFix: null, meanCn0DbHz: null });
  };
}
