/**
 * What two phones exchange through the relay, version 1 (flyplanar/relay, docs/protocol.md).
 * Pure: the encryption itself comes from the platform, see crypto.ts. Everything read here was
 * written by someone else's phone, so nothing is trusted before it has been checked.
 */
import { isDateString, normalisePublicHttpsEndpoint } from '@planar/shared';

export const DEFAULT_RELAY_URL = 'https://relay.flyplanar.app';

export type Slot = 'history' | 'upcoming';
export const SLOTS: readonly Slot[] = ['history', 'upcoming'];
/** Packets are padded to a multiple of this, so that their size says little about the flights. */
const BLOCK: Record<Slot, number> = { history: 8192, upcoming: 1024 };
/** The relay refuses anything larger. */
export const PACKET_LIMIT: Record<Slot, number> = { history: 512 * 1024, upcoming: 64 * 1024 };
const NONCE = 12;
const TAG = 16;

export interface Cipher {
  random(bytes: number): Promise<Uint8Array>;
  sha256(data: Uint8Array): Promise<Uint8Array>;
  /** AES-256-GCM with a new random nonce: `nonce ‖ ciphertext ‖ tag`. */
  seal(key: Uint8Array, plain: Uint8Array, additionalData: Uint8Array): Promise<Uint8Array>;
  /** Throws when the packet, the key or the additional data is not the right one. */
  open(key: Uint8Array, packet: Uint8Array, additionalData: Uint8Array): Promise<Uint8Array>;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function toBase64Url(bytes: Uint8Array): string {
  let result = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const word = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    result += ALPHABET[(word >> 18) & 63]! + ALPHABET[(word >> 12) & 63]!;
    if (i + 1 < bytes.length) result += ALPHABET[(word >> 6) & 63]!;
    if (i + 2 < bytes.length) result += ALPHABET[word & 63]!;
  }
  return result;
}

/** Decodes unpadded base64url of exactly `size` bytes, in its only valid spelling. */
export function fromBase64Url(value: string, size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  let buffer = 0;
  let bits = 0;
  let length = 0;
  for (const char of value) {
    const digit = ALPHABET.indexOf(char);
    if (digit < 0) throw new Error('invalid base64url');
    buffer = ((buffer << 6) | digit) & 0xffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      if (length < size) bytes[length] = (buffer >> bits) & 255;
      length++;
    }
  }
  if (length !== size || toBase64Url(bytes) !== value) throw new Error('invalid base64url');
  return bytes;
}

/**
 * Origin of a relay typed by the user or read in an invitation, or null. A friend's phone must be
 * able to reach it, so only a public HTTPS name will do: no IP address, no name of a home network.
 */
export function relayOrigin(value: string, allowLocal = false): string | null {
  const text = value.trim();
  if (allowLocal && /^http:\/\/localhost(:\d{1,5})?\/?$/.test(text)) return text.replace(/\/$/, '');
  try {
    const url = new URL(normalisePublicHttpsEndpoint(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`));
    const host = url.hostname.toLowerCase();
    if (url.pathname !== '/' && url.pathname !== '') return null;
    if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(host)) return null;
    if (/\.(?:local|localhost|internal|lan|home|arpa|test|invalid)$/.test(host)) return null;
    return `https://${host}${url.port ? `:${url.port}` : ''}`;
  } catch {
    return null;
  }
}

export interface Invitation {
  relay: string;
  space: string;
  invite: string;
  key: string;
}

const LINK = /^(.+)\/share\/?#1\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{43})$/;

export const invitationLink = ({ relay, space, invite, key }: Invitation) => `${relay}/share/#1.${space}.${invite}.${key}`;

/**
 * Reads an invitation, alone or inside the message it came with. The button of the relay's page gives
 * the same link under the app's own scheme, `planar://RELAY/share/#…`: Safari does not open an app for
 * an address typed or pasted in its bar.
 */
export function parseInvitation(text: string, allowLocal = false): Invitation | null {
  for (const word of text.split(/\s+/)) {
    const match = LINK.exec(word);
    if (!match) continue;
    const relay = relayOrigin(match[1]!.replace(/^planar:\/\//i, 'https://'), allowLocal);
    if (!relay) continue;
    const [, , space, invite, key] = match as unknown as [string, string, string, string, string];
    try {
      fromBase64Url(space, 16);
      fromBase64Url(invite, 32);
      fromBase64Url(key, 32);
    } catch {
      continue;
    }
    return { relay, space, invite, key };
  }
  return null;
}

/**
 * The link to put in a QR code. iOS opens the app for the web links of Planar's own relay; for the
 * others the camera would go through the browser, so the code takes the app's own scheme.
 */
export const scannableLink = (link: string) => (link.startsWith(`${DEFAULT_RELAY_URL}/`) ? link : link.replace(/^https:\/\//, 'planar://'));

/** Whether a link is an invitation, valid or not: its secrets must not travel any further in the app. */
export const looksLikeInvitation = (url: string) => /\/share\/?#/i.test(url);

/** What the relay keeps of a token or invitation: the SHA-256 of its bytes. */
export const secretHash = async (cipher: Cipher, secret: string) => toBase64Url(await cipher.sha256(fromBase64Url(secret, 32)));

const additionalData = (space: string, slot: Slot, revision: number) =>
  new TextEncoder().encode(`planar-relay/1|${space}|${slot}|${revision}`);

export async function sealPacket(cipher: Cipher, key: string, space: string, slot: Slot, revision: number, json: string): Promise<Uint8Array> {
  const text = new TextEncoder().encode(json);
  const plain = new Uint8Array(Math.ceil((4 + text.length) / BLOCK[slot]) * BLOCK[slot]);
  new DataView(plain.buffer).setUint32(0, text.length);
  plain.set(text, 4);
  return cipher.seal(fromBase64Url(key, 32), plain, additionalData(space, slot, revision));
}

export async function openPacket(cipher: Cipher, key: string, space: string, slot: Slot, revision: number, packet: Uint8Array): Promise<string> {
  if (packet.length < NONCE + TAG + 4 || packet.length > PACKET_LIMIT[slot]) throw new Error('invalid packet size');
  const plain = await cipher.open(fromBase64Url(key, 32), packet, additionalData(space, slot, revision));
  const length = new DataView(plain.buffer, plain.byteOffset, plain.byteLength).getUint32(0);
  if (length > plain.length - 4) throw new Error('damaged packet');
  return new TextDecoder().decode(plain.subarray(4, 4 + length));
}

/**
 * All a friend learns about a flight. Never a seat, a booking reference, a note, a position or a
 * track, and nothing that came from a flight-status provider: their terms do not let the app pass
 * it on. The friend's phone looks the status up by itself.
 */
export interface SharedFlight {
  /** Local departure date. */
  date: string;
  carrier: string | null;
  number: string | null;
  /** OurAirports identifiers: both phones carry the same airport database. */
  from: string;
  to: string;
  departureAt: number | null;
  durationMin: number | null;
}

type PackedFlight = [string, string | null, string | null, string, string, number | null, number | null];

const CARRIER = /^[A-Z0-9]{2,3}$/;
const NUMBER = /^[A-Z0-9]{1,8}$/;
const AIRPORT = /^[A-Z0-9-]{2,12}$/;
const MAX_FLIGHTS: Record<Slot, number> = { history: 10_000, upcoming: 500 };
const MAX_INSTANT = Date.UTC(2200, 0, 1);

const matching = (value: unknown, pattern: RegExp) => (typeof value === 'string' && pattern.test(value) ? value : null);
const within = (value: unknown, min: number, max: number) => (typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null);

function checkFlight(value: readonly unknown[]): SharedFlight | null {
  const [date, carrier, number, from, to, departureAt, durationMin] = value;
  if (typeof date !== 'string' || !isDateString(date)) return null;
  if (!matching(from, AIRPORT) || !matching(to, AIRPORT)) return null;
  const validNumber = matching(number, NUMBER);
  return {
    date,
    // A number without its airline, or the reverse, identifies nothing.
    carrier: validNumber && matching(carrier, CARRIER),
    number: matching(carrier, CARRIER) && validNumber,
    from: from as string,
    to: to as string,
    departureAt: within(departureAt, 0, MAX_INSTANT),
    durationMin: within(durationMin, 1, 2880),
  };
}

const pack = (f: SharedFlight): PackedFlight => [f.date, f.carrier, f.number, f.from, f.to, f.departureAt, f.durationMin];

/** The content of a packet. The same flights always give the same text, whatever the order they come in. */
export function packFlights(slot: Slot, flights: readonly SharedFlight[]): string {
  const rows = flights
    .map((flight) => checkFlight(pack(flight)))
    .filter((flight) => flight !== null)
    .map((flight) => JSON.stringify(pack(flight)))
    .sort();
  // Too many for one packet: the oldest of the past and the furthest ahead stay out.
  if (slot === 'history') rows.reverse();
  const room = PACKET_LIMIT[slot] - NONCE - TAG - BLOCK[slot];
  const kept: string[] = [];
  let size = 32;
  for (const row of rows) {
    size += row.length + 1;
    if (size > room || kept.length >= MAX_FLIGHTS[slot]) break;
    kept.push(row);
  }
  return `{"v":1,"flights":[${kept.join(',')}]}`;
}

/** Flights of a packet. Throws when it is not one; a single unusable flight is left out. */
export function unpackFlights(slot: Slot, json: string): SharedFlight[] {
  const content = JSON.parse(json) as { v?: unknown; flights?: unknown } | null;
  if (content?.v !== 1 || !Array.isArray(content.flights)) throw new Error('unknown packet version');
  return content.flights
    .slice(0, MAX_FLIGHTS[slot])
    .map((row: unknown) => (Array.isArray(row) ? checkFlight(row) : null))
    .filter((flight) => flight !== null);
}

/** Stable names for a list of flights, so that one keeps its identity from one packet to the next. */
export function flightKeys(flights: readonly SharedFlight[]): string[] {
  const seen = new Map<string, number>();
  return flights.map((f) => {
    const key = [f.date, `${f.carrier ?? ''}${f.number ?? ''}`, f.from, f.to].join('_');
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    return count ? `${key}_${count}` : key;
  });
}

/** A friend's flights are erased when the relay has not confirmed the share for this long. */
export const UNCONFIRMED_LIMIT_MS = 30 * 86_400_000;
/** The relay forgets that a share was ended after 60 days: past that, "unknown" may mean "ended". */
export const RESTORE_LIMIT_MS = 50 * 86_400_000;
