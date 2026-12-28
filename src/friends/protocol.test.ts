import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  DEFAULT_RELAY_URL,
  flightKeys,
  fromBase64Url,
  invitationLink,
  looksLikeInvitation,
  openPacket,
  packFlights,
  PACKET_LIMIT,
  parseInvitation,
  relayOrigin,
  scannableLink,
  sealPacket,
  toBase64Url,
  unpackFlights,
  type Cipher,
  type SharedFlight,
} from './protocol.ts';

const { subtle } = webcrypto;
const aes = (key: Uint8Array, use: 'encrypt' | 'decrypt') => subtle.importKey('raw', new Uint8Array(key), 'AES-GCM', false, [use]);
const cipher: Cipher = {
  random: async (n) => webcrypto.getRandomValues(new Uint8Array(n)),
  sha256: async (data) => new Uint8Array(await subtle.digest('SHA-256', new Uint8Array(data))),
  async seal(key, plain, additionalData) {
    const iv = webcrypto.getRandomValues(new Uint8Array(12));
    const sealed = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new Uint8Array(additionalData) }, await aes(key, 'encrypt'), new Uint8Array(plain));
    return Uint8Array.from([...iv, ...new Uint8Array(sealed)]);
  },
  open: async (key, packet, additionalData) =>
    new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: packet.slice(0, 12), additionalData: new Uint8Array(additionalData) }, await aes(key, 'decrypt'), packet.slice(12))),
};

const flight = (changes: Partial<SharedFlight> = {}): SharedFlight => ({
  date: '2026-12-28', carrier: 'AF', number: '6241', from: 'LFMN', to: 'LFPG', departureAt: 1_798_450_200_000, durationMin: 95, ...changes,
});
const secrets = () => ({
  space: Buffer.from(webcrypto.getRandomValues(new Uint8Array(16))).toString('base64url'),
  invite: Buffer.from(webcrypto.getRandomValues(new Uint8Array(32))).toString('base64url'),
  key: Buffer.from(webcrypto.getRandomValues(new Uint8Array(32))).toString('base64url'),
});

test('base64url matches Node and refuses any other spelling', () => {
  for (const size of [1, 2, 3, 16, 32]) {
    const bytes = webcrypto.getRandomValues(new Uint8Array(size));
    const text = Buffer.from(bytes).toString('base64url');
    assert.equal(toBase64Url(bytes), text);
    assert.deepEqual(fromBase64Url(text, size), bytes);
  }
  assert.throws(() => fromBase64Url('AB', 1)); // Same byte as "AA", spelled differently.
  assert.throws(() => fromBase64Url('AAAA', 2));
  assert.throws(() => fromBase64Url('A=', 1));
});

test('a relay is a public HTTPS name, and nothing else', () => {
  assert.equal(relayOrigin(' https://Relay.Example.com/ '), 'https://relay.example.com');
  assert.equal(relayOrigin('relay.example.com:8443'), null); // Read as a scheme, not as a host.
  assert.equal(relayOrigin('https://relay.example.com:8443'), 'https://relay.example.com:8443');
  assert.equal(relayOrigin('relay.example.com'), 'https://relay.example.com');
  for (const refused of ['http://relay.example.com', 'https://192.168.1.1', 'https://[::1]', 'https://2130706433', 'https://localhost', 'https://nas', 'https://nas.local', 'https://box.home.arpa', 'https://a:b@relay.example.com', 'https://relay.example.com/path', 'https://relay.example.com?x=1', 'javascript:alert(1)', 'http://localhost:8080', '']) {
    assert.equal(relayOrigin(refused), null, refused);
  }
  assert.equal(relayOrigin('http://localhost:8080', true), 'http://localhost:8080');
});

test('an invitation is read back from its link, even inside a message', () => {
  const invitation = { relay: 'https://relay.flyplanar.app', ...secrets() };
  const link = invitationLink(invitation);
  assert.deepEqual(parseInvitation(link), invitation);
  assert.deepEqual(parseInvitation(`Suis mes vols dans Planar :\n${link}\n`), invitation);
  assert.equal(parseInvitation(link.slice(0, -1)), null);
  assert.equal(parseInvitation(`${link}x`), null);
  assert.equal(parseInvitation(link.replace('https:', 'http:')), null);
  assert.equal(parseInvitation(link.replace('relay.flyplanar.app', '10.0.0.1')), null);
  assert.equal(parseInvitation(link.replace('#1.', '#2.')), null);
  assert.equal(looksLikeInvitation(link), true);
  assert.equal(looksLikeInvitation('https://relay.flyplanar.app/share/#damaged'), true);
  assert.equal(looksLikeInvitation('planar://flight/123'), false);
});

test('the button of the relay page gives the same invitation', () => {
  for (const relay of ['https://relay.flyplanar.app', 'https://relay.example.com:8443']) {
    const invitation = { relay, ...secrets() };
    const button = invitationLink(invitation).replace('https://', 'planar://');
    assert.equal(looksLikeInvitation(button), true);
    assert.deepEqual(parseInvitation(button), invitation);
    assert.equal(parseInvitation(button.slice(0, -1)), null);
  }
  const button = invitationLink({ relay: 'planar://relay.example.com', ...secrets() });
  for (const host of ['10.0.0.1', 'localhost:8080', 'nas.local', 'a:b@relay.example.com', 'http://relay.example.com', '']) {
    assert.equal(parseInvitation(button.replace('relay.example.com', host)), null, host);
  }
});

test('a packet only opens with its key, space, slot and revision', async () => {
  const { space, key } = secrets();
  const json = packFlights('upcoming', [flight()]);
  const packet = await sealPacket(cipher, key, space, 'upcoming', 3, json);
  assert.equal(packet.length, 12 + 1024 + 16);
  assert.equal(await openPacket(cipher, key, space, 'upcoming', 3, packet), json);
  await assert.rejects(openPacket(cipher, key, space, 'upcoming', 4, packet));
  await assert.rejects(openPacket(cipher, key, space, 'history', 3, packet));
  await assert.rejects(openPacket(cipher, key, secrets().space, 'upcoming', 3, packet));
  await assert.rejects(openPacket(cipher, secrets().key, space, 'upcoming', 3, packet));
  const damaged = Uint8Array.from(packet);
  damaged[40]! ^= 1;
  await assert.rejects(openPacket(cipher, key, space, 'upcoming', 3, damaged));
});

test('only what a friend may know is packed', () => {
  const row = { ...flight(), seat: '12A', id: 'local-id', aircraft_type: 'A320' };
  const json = packFlights('upcoming', [row]);
  assert.equal(json, '{"v":1,"flights":[["2026-12-28","AF","6241","LFMN","LFPG",1798450200000,95]]}');
  assert.deepEqual(unpackFlights('upcoming', json), [flight()]);
});

test('the same flights give the same text, and unusable values are left out', () => {
  const a = flight();
  const b = flight({ date: '2027-01-03', carrier: null, number: null, departureAt: null, durationMin: null });
  assert.equal(packFlights('history', [a, b]), packFlights('history', [b, a]));
  // An imported "number" can be anything the other app wrote.
  assert.deepEqual(unpackFlights('history', packFlights('history', [flight({ number: 'AF 12 / note' })])), [flight({ carrier: null, number: null })]);
  assert.deepEqual(unpackFlights('history', packFlights('history', [flight({ from: '<b>' })])), []);
});

test('a packet from someone else is checked value by value', () => {
  const read = (flights: unknown) => unpackFlights('upcoming', JSON.stringify({ v: 1, flights }));
  assert.deepEqual(read([null, 'x', {}, [], ['2026-13-01', 'AF', '1', 'LFMN', 'LFPG', null, null]]), []);
  assert.deepEqual(read([['2026-12-28', 'AF', '1', 'LFMN', 'LFPG', 1e300, -4, 'more']]), [flight({ number: '1', departureAt: null, durationMin: null })]);
  assert.equal(read(Array.from({ length: 2000 }, () => ['2026-12-28', 'AF', '1', 'LFMN', 'LFPG', null, null])).length, 500);
  assert.throws(() => unpackFlights('upcoming', '{"v":2,"flights":[]}'));
  assert.throws(() => unpackFlights('upcoming', 'null'));
  assert.throws(() => unpackFlights('upcoming', '{'));
});

test('a very long logbook still fits, and keeps the most recent flights', async () => {
  const day = (i: number) => new Date(Date.UTC(1990, 0, 1 + i)).toISOString().slice(0, 10);
  const flights = Array.from({ length: 12_000 }, (_, i) => flight({ date: day(i) }));
  const json = packFlights('history', flights);
  const { space, key } = secrets();
  assert.ok((await sealPacket(cipher, key, space, 'history', 1, json)).length <= PACKET_LIMIT.history);
  const kept = unpackFlights('history', json);
  assert.ok(kept.length > 5000);
  assert.ok(kept.some((f) => f.date === day(11_999)));
  assert.ok(!kept.some((f) => f.date === day(0)));
});

test('two identical flights keep distinct, stable keys', () => {
  const keys = flightKeys([flight(), flight(), flight({ number: '7' })]);
  assert.equal(new Set(keys).size, 3);
  assert.deepEqual(flightKeys([flight()]), [keys[0]]);
});

test('the code to scan opens the app whatever the relay', () => {
  const tail = `/share/#1.${'A'.repeat(22)}.${'A'.repeat(43)}.${'A'.repeat(43)}`;
  assert.equal(scannableLink(`${DEFAULT_RELAY_URL}${tail}`), `${DEFAULT_RELAY_URL}${tail}`);
  const other = scannableLink(`https://relay.example.org${tail}`);
  assert.equal(other, `planar://relay.example.org${tail}`);
  assert.equal(parseInvitation(other)?.relay, 'https://relay.example.org');
});
