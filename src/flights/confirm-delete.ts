import type { TFunction } from 'i18next';
import { Alert } from 'react-native';

/** Asks before deleting a flight, wherever that starts from: its page, or a swipe in the list. */
export function confirmFlightDeletion(t: TFunction, { onDelete, onCancel }: { onDelete: () => void; onCancel?: () => void }): void {
  Alert.alert(
    t('flights.deleteConfirm'),
    undefined,
    [
      { text: t('flights.cancel'), style: 'cancel', onPress: onCancel },
      { text: t('flights.delete'), style: 'destructive', onPress: onDelete },
    ],
    // Android only: closed by touching beside it.
    { cancelable: true, onDismiss: onCancel },
  );
}
