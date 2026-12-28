/**
 * Keeps shares up to date with their relays: ends the ones that must end, sends the user's flights,
 * reads the friends'. Nothing here touches a Planar instance. Contacts no relay until the user has
 * shared or followed something.
 */
import { localDateString } from '@planar/shared';
import * as Crypto from 'expo-crypto';
import { NetworkRequestError } from '@/network/request';
import { useSettings } from '@/settings/store';
import { friendsChanged, useFriendsActivity } from './activity';
import { phoneCipher } from './crypto';
import {
  DEFAULT_RELAY_URL,
  invitationLink,
  openPacket,
  packFlights,
  RESTORE_LIMIT_MS,
  sealPacket,
  secretHash,
  SLOTS,
  toBase64Url,
  UNCONFIRMED_LIMIT_MS,
  unpackFlights,
  type Invitation,
  type Slot,
} from './protocol';
import { claimSpace, deleteSpace, putSpace, readPacket, readSpace, RelayError, writePacket } from './relay';
import { forgetSpaceSecret, getSpaceSecret, saveSpaceSecret, storedSpaces, type SpaceSecret } from './secrets';
import {
  closingDone,
  confirmFollow,
  dropShare,
  endFriendship,
  forgetFollow,
  forgetStaleFlights,
  eraseFriends,
  flightsToShare,
  hasFriendWork,
  insertFollow,
  insertShare,
  listFriends,
  pendingClosings,
  purgeFriendStatuses,
  queueClosing,
  renameFriend,
  saveFriendFlights,
  setFlightPrivate,
  updateShare,
  type FollowRow,
  type Friend,
  type ShareRow,
} from './store';

/** An invitation can be used for a week (the relay decides, this is only shown until it has answered). */
const INVITATION_MS = 7 * 86_400_000;
const QUIET_MS = 60_000;
const CHANGE_DELAY_MS = 2_000;
const RETRY_MS = 60_000;
const RETRY_LIMIT_MS = 30 * 60_000;
/** More than enough, and it keeps the list of spaces small in the secure store. */
export const MAX_FRIENDS = 50;

const randomSecret = async (bytes: number) => toBase64Url(await phoneCipher.random(bytes));

let paused = false;
let running: Promise<void> | null = null;
let again = false;
let lastRun = 0;
let scheduled: ReturnType<typeof setTimeout> | null = null;
let retry: ReturnType<typeof setTimeout> | null = null;
let retryDelay = RETRY_MS;
/** Relays that asked to wait, and until when. */
const waits = new Map<string, number>();

/** Spaces being created or joined: known to the secure store, not yet to the database. */
const starting = new Set<string>();
let orphans: Promise<void> | null = null;

/** After a reinstallation, the secure store may still hold shares this app knows nothing about: end them. */
const queueOrphans = (): Promise<void> => (orphans ??= findOrphans().catch((error: unknown) => {
  orphans = null;
  throw error;
}));
async function findOrphans(): Promise<void> {
  const [stored, friends, closings] = await Promise.all([storedSpaces(), listFriends(), pendingClosings()]);
  const known = new Set([...friends.flatMap((f) => [f.share?.space, f.follow?.space]), ...closings, ...starting]);
  for (const space of stored) {
    if (known.has(space)) continue;
    // Joining was cut short: the relay may have said yes. The link must still work when opened again.
    const secret = await getSpaceSecret(space);
    if (secret?.role === 'reader' && secret.invite !== null && (secret.since ?? 0) > Date.now() - INVITATION_MS) continue;
    await queueClosing(space);
  }
}

const worthRetrying = (error: unknown) => error instanceof NetworkRequestError || (error instanceof RelayError && (error.refusal === 'later' || error.refusal === 'other' || error.refusal === 'full'));

async function runClosings(): Promise<unknown[]> {
  const results = await Promise.allSettled(
    (await pendingClosings()).map(async (space): Promise<void> => {
      const secret = await getSpaceSecret(space);
      // The token is enough to end it: from now on this phone can no longer read it, even if the relay is away.
      if (secret?.key) await saveSpaceSecret(space, { ...secret, key: '', invite: null });
      if (secret && !waiting(secret.relay)) {
        try {
          await deleteSpace(secret.relay, space, secret.token);
        } catch (error) {
          if (!(error instanceof RelayError) || (error.refusal !== 'unknown' && error.refusal !== 'gone')) throw noteWait(secret.relay, error);
        }
      } else if (secret) {
        throw new RelayError('later');
      }
      await forgetSpaceSecret(space);
      await closingDone(space);
    }),
  );
  return results.flatMap((r) => (r.status === 'rejected' ? [r.reason] : []));
}

const waiting = (relay: string) => (waits.get(relay) ?? 0) > Date.now();
function noteWait(relay: string, error: unknown): unknown {
  if (error instanceof RelayError && error.retryAfterMs) waits.set(relay, Date.now() + error.retryAfterMs);
  return error;
}

/** Day from which flights go in the "upcoming" packet: yesterday, for the ones that land after midnight. */
function firstUpcomingDay(): string {
  const day = new Date();
  day.setDate(day.getDate() - 1);
  return localDateString(day);
}

type Content = Record<Slot, { json: string; hash: string }>;

async function readContent(): Promise<Content> {
  const flights = await flightsToShare(firstUpcomingDay());
  const entry = async (slot: Slot) => {
    const json = packFlights(slot, flights[slot]);
    return { json, hash: toBase64Url(await phoneCipher.sha256(new TextEncoder().encode(json))) };
  };
  return { history: await entry('history'), upcoming: await entry('upcoming') };
}

async function syncShare(share: ShareRow, content: () => Promise<Content>): Promise<void> {
  if (share.state === 'expired' || share.state === 'lost') return;
  if (waiting(share.relay)) return;
  const secret = await getSpaceSecret(share.space);
  if (!secret) return updateShare(share.space, { state: 'lost' });
  const { relay, token, key } = secret;
  try {
    let state;
    try {
      state = await readSpace(relay, share.space, token);
    } catch (error) {
      if (!(error instanceof RelayError) || error.refusal !== 'unknown') throw error;
      state = await restoreShare(share, secret);
      if (!state) return;
    }
    const reader = share.reader ?? state.reader;
    await updateShare(share.space, {
      state: reader ? 'joined' : 'invited',
      reader,
      invite_expires_at: reader ? null : (state.inviteExpiresAt ?? share.invite_expires_at),
      confirmed_at: Date.now(),
    });
    if (reader && share.state !== 'joined') friendsChanged();
    // The link opens nothing any more: no reason to keep its secret.
    if (reader && secret.invite) await saveSpaceSecret(share.space, { ...secret, invite: null });

    const packets = await content();
    for (const slot of SLOTS) {
      const revision = slot === 'history' ? share.history_revision : share.upcoming_revision;
      const hash = slot === 'history' ? share.history_hash : share.upcoming_hash;
      const { json, hash: newHash } = packets[slot];
      if (hash === newHash && revision === state.packets[slot]) continue;
      const next = Math.max(revision, state.packets[slot]) + 1;
      await writePacket(relay, share.space, token, slot, next, await sealPacket(phoneCipher, key, share.space, slot, next, json));
      await updateShare(share.space, slot === 'history' ? { history_revision: next, history_hash: newHash } : { upcoming_revision: next, upcoming_hash: newHash });
    }
  } catch (error) {
    if (error instanceof RelayError && error.refusal === 'gone') {
      if (share.reader === null && error.closedBy === 'expired') {
        await updateShare(share.space, { state: 'expired', invite_expires_at: null });
        await forgetSpaceSecret(share.space);
      } else if (error.closedBy === 'expired') {
        await dropShare(share.space);
      } else {
        await endFriendship(share.friend_id, true);
      }
      return;
    }
    throw noteWait(relay, error);
  }
}

/** The relay no longer knows this space: put it back, unless it may well have been ended there. */
async function restoreShare(share: ShareRow, secret: SpaceSecret) {
  const usable = share.reader !== null || (secret.invite !== null && (share.invite_expires_at ?? 0) > Date.now());
  if (!usable) {
    await updateShare(share.space, { state: 'expired', invite_expires_at: null });
    await forgetSpaceSecret(share.space);
    return null;
  }
  if (Date.now() - share.confirmed_at > RESTORE_LIMIT_MS) {
    await dropShare(share.space);
    return null;
  }
  await putSpace(secret.relay, share.space, secret.token, share.reader !== null ? { reader: share.reader } : { invite: await secretHash(phoneCipher, secret.invite!) });
  return readSpace(secret.relay, share.space, secret.token);
}

async function syncFollow(follow: FollowRow): Promise<void> {
  const secret = await getSpaceSecret(follow.space);
  // Without its key this phone will never read this share again: do not keep what it once said.
  if (!secret) return forgetFollow(follow.friend_id);
  const { relay, token, key } = secret;
  let confirmedAt = follow.confirmed_at;
  try {
    if (waiting(relay)) throw new RelayError('later');
    const { role, packets } = await readSpace(relay, follow.space, token);
    if (role !== 'reader') throw new RelayError('other');
    await confirmFollow(follow.space);
    confirmedAt = Date.now();
    for (const slot of SLOTS) {
      const known = slot === 'history' ? follow.history_revision : follow.upcoming_revision;
      // An older packet is never read again, whatever the relay says.
      if (packets[slot] <= known) continue;
      const { revision, packet } = await readPacket(relay, follow.space, token, slot);
      if (revision <= known) continue;
      await saveFriendFlights(follow, slot, revision, unpackFlights(slot, await openPacket(phoneCipher, key, follow.space, slot, revision, packet)));
    }
  } catch (error) {
    if (error instanceof RelayError && error.refusal === 'gone') return endFriendship(follow.friend_id, true);
    if (Date.now() - confirmedAt > UNCONFIRMED_LIMIT_MS) await forgetStaleFlights(follow.friend_id);
    throw noteWait(relay, error);
  }
}

async function run(): Promise<void> {
  await queueOrphans();
  await purgeFriendStatuses();
  if (!(await hasFriendWork())) return useFriendsActivity.setState({ offline: false, unsent: false });
  useFriendsActivity.setState({ syncing: true });
  try {
    const failures = await runClosings();
    const friends = await listFriends();
    let packed: Promise<Content> | null = null;
    const content = () => (packed ??= readContent());
    const results = await Promise.allSettled(friends.flatMap(({ share, follow }) => [...(share ? [syncShare(share, content)] : []), ...(follow ? [syncFollow(follow)] : [])]));
    failures.push(...results.flatMap((r) => (r.status === 'rejected' ? [r.reason] : [])));
    // Ended by the other side, or their flights erased: this ends our side too, without waiting for the next time.
    if ((await pendingClosings()).length) await runClosings();
    if (__DEV__) for (const failure of failures) console.warn('friends sync:', failure instanceof Error ? failure.message : 'failed');
    const offline = failures.some(worthRetrying);
    useFriendsActivity.setState(offline ? { offline } : { offline, unsent: false });
    retryLater(offline);
  } finally {
    useFriendsActivity.setState({ syncing: false });
    friendsChanged();
  }
}

/** Something did not reach its relay: tries again by itself, less and less often. */
function retryLater(needed: boolean): void {
  if (retry) clearTimeout(retry);
  retry = needed ? setTimeout(() => void syncFriends(), retryDelay) : null;
  retryDelay = needed ? Math.min(retryDelay * 2, RETRY_LIMIT_MS) : RETRY_MS;
}

/** Exchanges everything now; one exchange at a time, a change during one starts another. */
export function syncFriends(): Promise<void> {
  if (paused) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        lastRun = Date.now();
        await run();
      } while (again && !paused);
    } catch (error) {
      // The secure store is closed until the phone is first unlocked: the next run will do.
      if (__DEV__) console.warn('friends sync:', error instanceof Error ? error.message : 'failed');
    } finally {
      running = null;
    }
  })();
  return running;
}

/** For screens and app openings: nothing if it was just done. */
export const refreshFriends = (): Promise<void> => (Date.now() - lastRun < QUIET_MS ? Promise.resolve() : syncFriends());

/** The user's flights changed. Grouped, as an import can add hundreds of them. */
export function requestFriendsSync(): void {
  if (scheduled) clearTimeout(scheduled);
  scheduled = setTimeout(() => {
    scheduled = null;
    void syncFriends();
  }, CHANGE_DELAY_MS);
}

/** Relay of the next invitations. */
export const currentRelay = () => useSettings.getState().relayUrl ?? DEFAULT_RELAY_URL;

export class TooManyFriendsError extends Error {
  override name = 'TooManyFriendsError';
}

export class AlreadySharedError extends Error {
  override name = 'AlreadySharedError';
}

/** Invites a new friend, or invites again one who did not use their link. Needs the network. Returns the link. */
export async function inviteFriend(friend: { id: string } | { name: string }): Promise<{ friendId: string; link: string }> {
  await queueOrphans();
  const friends = await listFriends();
  const known = 'id' in friend ? friends.find((f) => f.id === friend.id) : undefined;
  if (!known && friends.length >= MAX_FRIENDS) throw new TooManyFriendsError();
  // They have just used their link: another one would cut them off.
  if (known?.share?.state === 'joined') throw new AlreadySharedError();
  const invitation: Invitation = { relay: currentRelay(), space: await randomSecret(16), invite: await randomSecret(32), key: await randomSecret(32) };
  const { relay, space, invite, key } = invitation;
  const token = await randomSecret(32);
  starting.add(space);
  try {
    await saveSpaceSecret(space, { role: 'owner', relay, token, key, invite });
    try {
      await putSpace(relay, space, token, { invite: await secretHash(phoneCipher, invite) });
    } catch (error) {
      // The relay may have opened it before the connection was lost.
      await queueClosing(space);
      throw error;
    }
    if (known?.share) await dropShare(known.share.space);
    const target = known ?? { id: Crypto.randomUUID(), name: 'name' in friend ? friend.name : '' };
    await insertShare(target, { space, relay, invite_expires_at: Date.now() + INVITATION_MS });
    friendsChanged();
    void syncFriends();
    return { friendId: target.id, link: invitationLink(invitation) };
  } finally {
    starting.delete(space);
  }
}

/** The link of an invitation nobody has used yet. */
export async function pendingInvitationLink(share: ShareRow): Promise<string | null> {
  if (share.state !== 'invited') return null;
  const secret = await getSpaceSecret(share.space);
  return secret?.invite ? invitationLink({ relay: secret.relay, space: share.space, invite: secret.invite, key: secret.key }) : null;
}

/** Asks only whether this invitation has just been used, for the screen that shows it. The usual exchange follows when it has. */
export async function checkInvitation(share: ShareRow): Promise<void> {
  if (paused || running || waiting(share.relay)) return;
  const secret = await getSpaceSecret(share.space);
  if (!secret) return;
  try {
    if ((await readSpace(share.relay, share.space, secret.token)).reader) await syncFriends();
  } catch (error) {
    noteWait(share.relay, error);
  }
}

export class OwnInvitationError extends Error {
  override name = 'OwnInvitationError';
}

/** Joins the share of an invitation. Only ever called from the "Follow" button. */
export async function followFriend(invitation: Invitation, friend: { id: string } | { name: string }): Promise<string> {
  await queueOrphans();
  const { relay, space, invite, key } = invitation;
  const friends = await listFriends();
  const known = 'id' in friend ? friends.find((f) => f.id === friend.id) : undefined;
  if (!known && friends.length >= MAX_FRIENDS) throw new TooManyFriendsError();
  if (friends.some((f) => f.share?.space === space)) throw new OwnInvitationError();
  const already = friends.find((f) => f.follow?.space === space);
  if (already) return already.id;
  // The user ended this one, and the relay is about to be told.
  if ((await pendingClosings()).includes(space)) throw new RelayError('gone');
  // The same token when trying again: the relay may have accepted it before the connection was lost.
  const before = await getSpaceSecret(space);
  if (before?.role === 'owner') throw new OwnInvitationError();
  const secret: SpaceSecret = before ?? { role: 'reader', relay, token: await randomSecret(32), key, invite, since: Date.now() };
  starting.add(space);
  try {
    await saveSpaceSecret(space, secret);
    try {
      await claimSpace(relay, space, invite, await secretHash(phoneCipher, secret.token));
    } catch (error) {
      if (error instanceof RelayError && (error.refusal === 'used' || error.refusal === 'gone' || error.refusal === 'unknown')) await forgetSpaceSecret(space);
      throw error;
    }
    const replaced = known?.follow?.space;
    const target = known ?? { id: Crypto.randomUUID(), name: 'name' in friend ? friend.name : '' };
    await insertFollow(target, { space, relay });
    await saveSpaceSecret(space, { ...secret, invite: null });
    if (replaced) await queueClosing(replaced);
    friendsChanged();
    await syncFriends();
    return target.id;
  } finally {
    starting.delete(space);
  }
}

/** This phone no longer has what it takes to end what it shares with this friend: only they can. */
export async function cannotEndShare({ share }: Friend): Promise<boolean> {
  return share !== null && share.state !== 'expired' && (await getSpaceSecret(share.space)) === null;
}

/** Ends both directions. Local at once; the promise says whether the relay has already been told. */
export async function removeFriend(friend: Friend): Promise<boolean> {
  await endFriendship(friend.id);
  friendsChanged();
  await runClosings();
  const left = (await pendingClosings()).length;
  friendsChanged();
  return left === 0;
}

export async function setFriendName(id: string, name: string): Promise<void> {
  await renameFriend(id, name);
  friendsChanged();
}

export async function keepFlightPrivate(flightId: string, on: boolean): Promise<void> {
  await setFlightPrivate(flightId, on);
  useFriendsActivity.setState({ unsent: true });
  requestFriendsSync();
}

/** Holds exchanges off while the phone's data is being erased. */
export async function withFriendsPaused<T>(task: () => Promise<T>): Promise<T> {
  paused = true;
  try {
    await running;
    return await task();
  } finally {
    paused = false;
    requestFriendsSync();
  }
}

/**
 * "Erase everything": friends and their flights leave this phone whatever happens. Throws when a
 * relay could not be told (the shares then end the next time it answers), or when this phone lost
 * what it takes to end one.
 */
export async function eraseFriendsEverywhere(): Promise<void> {
  const stuck = await Promise.all((await listFriends()).map(cannotEndShare)).catch(() => [false]);
  await eraseFriends();
  friendsChanged();
  // Also those the database never knew, such as an invitation being accepted.
  for (const space of await storedSpaces()) await queueClosing(space);
  await runClosings();
  if ((await pendingClosings()).length) throw new Error('some shares are still to be ended on their relay');
  if (stuck.includes(true)) throw new Error('some shares cannot be ended from this phone');
}
