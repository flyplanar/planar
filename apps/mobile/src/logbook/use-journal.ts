import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useFlightsActivity } from '@/flights/activity';
import { loadJournal, type JournalItem } from './journal';

/** The journal, read again each time the screen is shown and when a finished flight gets its real times. Null while it loads. */
export function useJournal(): { items: JournalItem[] | null; reload: () => void } {
  const [items, setItems] = useState<JournalItem[] | null>(null);
  const version = useFlightsActivity((s) => s.version);
  useFocusEffect(
    useCallback(() => {
      // The version must be used, or the React compiler drops it.
      let active = version >= 0;
      void loadJournal().then(
        (journal) => active && setItems(journal),
        () => active && setItems([]),
      );
      return () => {
        active = false;
      };
    }, [version]),
  );
  const reload = () => void loadJournal().then(setItems, () => undefined);
  return { items, reload };
}
