/**
 * Boarding pass sources other than the live camera: a screenshot or photo (decoded on the
 * device; on iOS the system decoder only reads QR codes from images, so PDF417 / Aztec passes
 * must be scanned with the camera), and an Apple Wallet .pkpass file (zip whose pass.json holds
 * the barcode text).
 */
import { boardingPassTextFromPassJson, looksLikeBoardingPass } from '@planar/shared';
import { scanFromURLAsync, type BarcodeType } from 'expo-camera';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { strFromU8, unzipSync } from 'fflate';

export const BOARDING_PASS_BARCODES: BarcodeType[] = ['pdf417', 'aztec', 'qr', 'datamatrix'];

export type ImportResult = { kind: 'ok'; text: string } | { kind: 'canceled' } | { kind: 'none' };

export async function importFromImage(): Promise<ImportResult> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', quality: 1 });
  if (picked.canceled || !picked.assets[0]) return { kind: 'canceled' };
  const found = await scanFromURLAsync(picked.assets[0].uri, BOARDING_PASS_BARCODES);
  const text = found.map((b) => b.data).find(looksLikeBoardingPass);
  return text ? { kind: 'ok', text } : { kind: 'none' };
}

/** Barcode text in the bytes of a .pkpass archive, or null. */
export function textFromPkpass(bytes: Uint8Array): string | null {
  // An archive made from a folder has it one level down.
  const json = Object.values(unzipSync(bytes, { filter: (f) => /^([^/]+\/)?pass\.json$/.test(f.name) }))[0];
  if (!json) return null;
  try {
    // pass.json may start with a UTF-8 byte order mark.
    return boardingPassTextFromPassJson(JSON.parse(strFromU8(json).replace(/^﻿/, '')));
  } catch {
    return null;
  }
}

export async function importFromWalletPass(): Promise<ImportResult> {
  const picked = await File.pickFileAsync({ mimeTypes: ['application/vnd.apple.pkpass', 'application/octet-stream', 'application/zip'] });
  if (picked.canceled || !picked.result) return { kind: 'canceled' };
  try {
    const text = textFromPkpass(await picked.result.bytes());
    return text ? { kind: 'ok', text } : { kind: 'none' };
  } catch {
    return { kind: 'none' };
  }
}
