/** The phone's own cryptography (CryptoKit on iOS, javax.crypto on Android) for the sharing protocol. */
import * as Crypto from 'expo-crypto';
import type { Cipher } from './protocol';

export const phoneCipher: Cipher = {
  // The asynchronous one: in development, the synchronous one can fall back to Math.random.
  random: (bytes) => Crypto.getRandomBytesAsync(bytes),
  sha256: async (data) => new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new Uint8Array(data))),
  async seal(key, plain, additionalData) {
    const sealed = await Crypto.aesEncryptAsync(plain, await Crypto.AESEncryptionKey.import(key), {
      additionalData,
      nonce: { length: 12 },
      tagLength: 16,
    });
    return sealed.combined();
  },
  async open(key, packet, additionalData) {
    const sealed = Crypto.AESSealedData.fromCombined(packet, { ivLength: 12, tagLength: 16 });
    return Crypto.aesDecryptAsync(sealed, await Crypto.AESEncryptionKey.import(key), { additionalData, output: 'bytes' });
  },
};
