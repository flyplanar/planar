/**
 * Which server the user accepted without the usual protection: plain HTTP, or one precise certificate.
 * Everything else the app contacts stays on HTTPS with a certificate the system trusts.
 */
import * as SecureStore from 'expo-secure-store';

export const INSTANCE_TRUST_KEY = 'planar.instance.trust';

/** The accepted certificate, or null for plain HTTP. */
export type AcceptedRisk = { fingerprint: string | null };

const accepted = new Map<string, AcceptedRisk>();
let loading: Promise<void> | null = null;

/** `https://host:port`, in lowercase and without the path. */
const originOf = (url: string) => /^https?:\/\/[^/?#]+/i.exec(url)?.[0].toLowerCase() ?? '';

function load(): Promise<void> {
  loading ??= SecureStore.getItemAsync(INSTANCE_TRUST_KEY)
    .then((raw) => {
      if (!raw) return;
      const { origin, fingerprint } = JSON.parse(raw) as { origin?: unknown; fingerprint?: unknown };
      if (typeof origin !== 'string' || accepted.has(origin)) return;
      if (fingerprint === null || typeof fingerprint === 'string') accepted.set(origin, { fingerprint });
    })
    .catch(() => {
      // The keychain is closed while the phone is locked: ask it again next time.
      loading = null;
    });
  return loading;
}

export async function acceptedRisk(url: string): Promise<AcceptedRisk | undefined> {
  await load();
  return accepted.get(originOf(url));
}

/** Accepts a server until the app closes; `keepRisk` makes it last. */
export const acceptRisk = (url: string, risk: AcceptedRisk) => void accepted.set(originOf(url), risk);

/** Called when the phone is linked to this instance: what was accepted for it is remembered, and nothing else. */
export async function keepRisk(url: string): Promise<void> {
  const origin = originOf(url);
  const risk = accepted.get(origin);
  for (const other of [...accepted.keys()]) if (other !== origin) accepted.delete(other);
  if (risk) await SecureStore.setItemAsync(INSTANCE_TRUST_KEY, JSON.stringify({ origin, ...risk }));
  else await SecureStore.deleteItemAsync(INSTANCE_TRUST_KEY);
}

export async function forgetRisk(): Promise<void> {
  await load();
  accepted.clear();
  await SecureStore.deleteItemAsync(INSTANCE_TRUST_KEY);
}
