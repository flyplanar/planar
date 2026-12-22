/**
 * Airline logos for the iOS widget. The widget extension cannot read the app's own files, so the
 * bundled PNGs it needs are copied to the directory both can open.
 */
import { File, Directory } from 'expo-file-system';
import { widgetsDirectory } from 'expo-widgets';
import type { AirlineRow } from '@/db/airlines';

const PREFIX = 'airline-';

/** file:// URL of the logo for the widget, or '' when it has none or cannot be shared. */
export function shareAirlineLogo(airline: AirlineRow): string {
  if (!airline.logo || !widgetsDirectory) return '';
  try {
    const file = new File(widgetsDirectory, `${PREFIX}${airline.icao}.png`);
    // An app update may ship a new logo: a different size is enough to notice it.
    if (!file.exists || file.size !== airline.logo.length) file.write(airline.logo);
    return file.uri;
  } catch {
    return '';
  }
}

/** Delete the copied logos, which tell which airlines the user flies with. */
export function clearSharedAirlineLogos(): void {
  if (!widgetsDirectory) return;
  const directory = new Directory(widgetsDirectory);
  if (!directory.exists) return;
  for (const entry of directory.list()) {
    if (entry instanceof File && entry.name.startsWith(PREFIX)) entry.delete();
  }
}
