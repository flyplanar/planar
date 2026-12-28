/** Photos the user keeps with a flight: copies in the app's documents, never sent anywhere. */
import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { getAppDb } from '@/db/app-db';
import { serialWrite } from '@/db/serial-write';

export const PHOTOS_DIRECTORY = 'flight-photos';
export const MAX_PHOTOS = 20;

export interface FlightPhoto {
  file: string;
  width: number;
  height: number;
  uri: string;
}

const directory = () => new Directory(Paths.document, PHOTOS_DIRECTORY);

export async function listFlightPhotos(flightId: string): Promise<FlightPhoto[]> {
  const db = await getAppDb();
  const rows = await db.getAllAsync<Omit<FlightPhoto, 'uri'>>('SELECT file, width, height FROM flight_photos WHERE flight_id = ? ORDER BY added_at, file', [flightId]);
  // The path of the app changes with its updates: only the name is stored.
  return rows.map((row) => ({ ...row, uri: new File(directory(), row.file).uri }));
}

/** Lets the user pick photos and copies them. False when nothing was added. */
export async function addFlightPhotos(flightId: string, room: number): Promise<boolean> {
  const picked = await launchImageLibraryAsync({ mediaTypes: 'images', allowsMultipleSelection: true, selectionLimit: room, orderedSelection: true, quality: 0.8 });
  if (picked.canceled) return false;
  const folder = directory();
  folder.create({ intermediates: true, idempotent: true });
  const db = await getAppDb();
  const now = Date.now();
  // Android may return more than the limit.
  for (const [index, asset] of picked.assets.slice(0, room).entries()) {
    const extension = /\.([a-z0-9]{2,5})$/i.exec(asset.uri)?.[1]?.toLowerCase() ?? 'jpg';
    const file = new File(folder, `${randomUUID()}.${extension}`);
    await new File(asset.uri).copy(file);
    try {
      await serialWrite(() =>
        db.runAsync('INSERT INTO flight_photos (file, flight_id, width, height, added_at) VALUES (?, ?, ?, ?, ?)', [file.name, flightId, asset.width, asset.height, now + index]),
      );
    } catch (error) {
      file.delete();
      throw error;
    }
  }
  return true;
}

export async function deleteFlightPhoto(name: string): Promise<void> {
  const db = await getAppDb();
  await serialWrite(() => db.runAsync('DELETE FROM flight_photos WHERE file = ?', [name]));
  deletePhotoFiles([name]);
}

/** Removes the files of a deleted flight, whose rows left with it. */
export function deletePhotoFiles(names: readonly string[]): void {
  for (const name of names) {
    const file = new File(directory(), name);
    if (file.exists) file.delete();
  }
}
