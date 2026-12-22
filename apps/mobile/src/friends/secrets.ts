/**
 * Tokens and keys of the shares, one entry of the secure store per space, plus the list of spaces.
 * On iOS that store outlives the app: thanks to the list, a reinstalled app can still end the
 * shares it no longer knows, instead of leaving them open on the relay.
 */
import * as SecureStore from 'expo-secure-store';

export type SpaceSecret =
  | { role: 'owner'; relay: string; token: string; key: string; invite: string | null }
  /** `invite` stays until the relay's yes has arrived; `since`: when it was first asked. */
  | { role: 'reader'; relay: string; token: string; key: string; invite: string | null; since?: number };

const INDEX = 'planar.friends';
const entry = (space: string) => `planar.friends.${space}`;
/** Readable by the background refresh, once the phone has been unlocked since it started. */
const OPTIONS = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK } as const;

let writes: Promise<unknown> = Promise.resolve();
function serial<T>(task: () => Promise<T>): Promise<T> {
  const run = writes.then(task);
  writes = run.catch(() => undefined);
  return run;
}

export async function storedSpaces(): Promise<string[]> {
  const raw = await SecureStore.getItemAsync(INDEX, OPTIONS);
  return raw ? raw.split(',') : [];
}

/** Null when the store has no such entry; throws when it cannot be read for now. */
export async function getSpaceSecret(space: string): Promise<SpaceSecret | null> {
  const raw = await SecureStore.getItemAsync(entry(space), OPTIONS);
  return raw ? (JSON.parse(raw) as SpaceSecret) : null;
}

export const saveSpaceSecret = (space: string, secret: SpaceSecret): Promise<void> =>
  serial(async () => {
    const spaces = await storedSpaces();
    // Listed first: an entry without its line in the list could never be found again.
    if (!spaces.includes(space)) await SecureStore.setItemAsync(INDEX, [...spaces, space].join(','), OPTIONS);
    await SecureStore.setItemAsync(entry(space), JSON.stringify(secret), OPTIONS);
  });

export const forgetSpaceSecret = (space: string): Promise<void> =>
  serial(async () => {
    await SecureStore.deleteItemAsync(entry(space), OPTIONS);
    const spaces = (await storedSpaces()).filter((other) => other !== space);
    if (spaces.length) await SecureStore.setItemAsync(INDEX, spaces.join(','), OPTIONS);
    else await SecureStore.deleteItemAsync(INDEX, OPTIONS);
  });
