/** Wallet passes sent to Planar from the share sheet of another app (see plugins/with-share-extension). */
import { router, usePathname } from 'expo-router';
import { useEffect, useEffectEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';
import { create } from 'zustand';
import { handOffPass } from './store';

/** Goes up each time the app is opened with a pass; 0 once it has been read. */
const useShared = create<{ waiting: number }>()(() => ({ waiting: 0 }));

/** The address the share extension opens the app with; the pass itself is left in the app group. */
export function isSharedPassLink(path: string): boolean {
  try {
    return new URL(path).hostname === 'expo-sharing';
  } catch {
    return false;
  }
}

export const noteSharedPass = (): void => useShared.setState(({ waiting }) => ({ waiting: waiting + 1 }));

/** Barcode text of the first shared file that holds a boarding pass, or null. */
async function readSharedPass(): Promise<string | null> {
  const [{ clearSharedPayloads, getResolvedSharedPayloadsAsync }, { File }, { textFromPkpass }] = await Promise.all([
    import('expo-sharing'),
    import('expo-file-system'),
    import('./import'),
  ]);
  try {
    for (const { contentUri } of await getResolvedSharedPayloadsAsync()) {
      if (!contentUri) continue;
      try {
        const text = textFromPkpass(await new File(contentUri).bytes());
        if (text) return text;
      } catch {
        // Not a pass: the next file may be one.
      }
    }
    return null;
  } finally {
    // Also deletes the copy of the pass, which holds the passenger's name and booking.
    clearSharedPayloads();
  }
}

/** Fills in "Add a flight" with the pass the app was opened with, once there are screens to show it over. */
export function useSharedPass(ready: boolean): void {
  const { t } = useTranslation();
  const waiting = useShared((s) => s.waiting);
  const pathname = usePathname();

  const show = useEffectEvent((text: string | null) => {
    if (!text) return Alert.alert(t('scan.sharedTitle'), t('scan.sharedNone'));
    handOffPass(text);
    // The form reads the pass by itself when it is already there.
    if (pathname === '/scan' || pathname === '/wallet') router.back();
    else if (pathname !== '/add') router.push('/add', { withAnchor: true });
  });

  useEffect(() => {
    if (!ready || !waiting) return;
    // Left to the end of the current navigation: on a cold start the tabs are only being mounted.
    const timer = setTimeout(() => {
      useShared.setState({ waiting: 0 });
      void readSharedPass()
        .catch(() => null)
        .then((text) => show(text));
    }, 300);
    return () => clearTimeout(timer);
  }, [ready, waiting]);
}
