import type { TFunction } from 'i18next';
import { Share } from 'react-native';

/**
 * Hands the link to the app the user picks. It opens the share to the first person who uses it.
 * Text and link travel as one: given apart, "Copy" keeps only the text.
 */
export async function sendInvitation(link: string, t: TFunction): Promise<void> {
  await Share.share({ message: `${t('friends.message')}\n${link}` }).catch(() => undefined);
}
