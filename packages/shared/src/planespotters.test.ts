import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aircraftPhotoUrl, parseAircraftPhoto } from './planespotters.ts';

const photo = {
  id: '000001',
  thumbnail: { src: 'https://cdn.example.net/a_t.jpg', size: { width: 200, height: 133 } },
  thumbnail_large: { src: 'https://cdn.example.net/a_280.jpg', size: { width: 420, height: 280 } },
  link: 'https://www.planespotters.net/photo/000001/b-hoy',
  photographer: 'Jane Doe',
};

test('the registration is normalised and escaped in the address', () => {
  assert.equal(aircraftPhotoUrl(' oe-ivt '), 'https://api.planespotters.net/pub/photos/reg/OE-IVT');
  assert.equal(aircraftPhotoUrl('A/B'), 'https://api.planespotters.net/pub/photos/reg/A%2FB');
});

test('the large picture is used, with its page and photographer', () => {
  assert.deepEqual(parseAircraftPhoto({ photos: [photo] }), {
    imageUrl: 'https://cdn.example.net/a_280.jpg',
    width: 420,
    height: 280,
    pageUrl: photo.link,
    photographer: 'Jane Doe',
  });
});

test('no photo when there is none, or none that can be credited and opened', () => {
  assert.equal(parseAircraftPhoto({ photos: [] }), null);
  assert.equal(parseAircraftPhoto({ error: 'nope' }), null);
  assert.equal(parseAircraftPhoto(null), null);
  assert.equal(parseAircraftPhoto({ photos: [{ ...photo, photographer: '' }] }), null);
  assert.equal(parseAircraftPhoto({ photos: [{ ...photo, link: 'https://planespotters.net.evil.example/x' }] }), null);
  assert.equal(parseAircraftPhoto({ photos: [{ ...photo, link: 'javascript:alert(1)' }] }), null);
});
