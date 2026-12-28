import assert from 'node:assert/strict';
import test from 'node:test';
import { readLimited } from './read-limited.ts';

test('a body is read whole up to the limit', async () => {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(Uint8Array.of(1, 2));
      controller.enqueue(Uint8Array.of(3));
      controller.close();
    },
  });
  assert.deepEqual([...(await readLimited(new Response(stream), 3))], [1, 2, 3]);
  assert.equal((await readLimited(new Response(null), 3)).length, 0);
});

test('a body that does not say its size is dropped at the limit, not at its end', async () => {
  let sent = 0;
  let cancelled = false;
  const endless = new ReadableStream<Uint8Array>({
    pull(controller) {
      sent += 1;
      controller.enqueue(new Uint8Array(1000));
    },
    cancel() {
      cancelled = true;
    },
  });
  await assert.rejects(readLimited(new Response(endless), 10_000), /too large/);
  assert.ok(sent < 20, `${sent} pieces`);
  assert.equal(cancelled, true);
  await assert.rejects(readLimited(new Response('abcd', { headers: { 'content-length': '4' } }), 3), /too large/);
});
