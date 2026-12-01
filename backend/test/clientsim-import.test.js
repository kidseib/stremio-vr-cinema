import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { serveClientSimLibrary } from '../tools/clientsim-import.mjs';

const sample = { version: 1, cacheSeconds: 900, items: [{ title: 'Synthetic entry', description: '', mediaId: 'bbb' }] };

function startLocalImport(t, ttl = 5000) {
  const controller = new AbortController();
  t.after(() => controller.abort());

  const { promise: link, resolve: onLink } = Promise.withResolvers();
  const outcome = serveClientSimLibrary(sample, { port: 0, ttl, signal: controller.signal, onLink });
  return { link, outcome, controller };
}

test('ClientSim import binds to loopback, rejects probes, and serves exactly one private projection', async t => {
  const { link, outcome } = startLocalImport(t);
  const url = await link;
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/v1\/library\/[a-f0-9]{64}$/);
  assert.equal((await fetch(url, { method: 'HEAD' })).status, 404);
  assert.equal((await fetch(url, { method: 'POST' })).status, 404);
  assert.equal((await fetch(url + '?detail=true')).status, 404);
  assert.equal((await fetch(new URL('/v1/library/unknown', url))).status, 404);
  const replies = await Promise.allSettled([fetch(url), fetch(url)]);
  const successes = replies.filter(reply => reply.status === 'fulfilled' && reply.value.ok);
  assert.equal(successes.length, 1);
  assert.match(successes[0].value.headers.get('cache-control'), /no-store/);
  assert.deepEqual(await successes[0].value.json(), sample);
  assert.equal(await outcome, 'redeemed');
  await assert.rejects(fetch(url));
});

test('an unredeemed ClientSim projection stops serving when it expires or is cancelled', async t => {
  const expiring = startLocalImport(t, 10);
  await expiring.link;
  assert.equal(await expiring.outcome, 'expired');
  await assert.rejects(fetch(await expiring.link));

  const cancelled = startLocalImport(t);
  const url = await cancelled.link;
  cancelled.controller.abort();
  assert.equal(await cancelled.outcome, 'cancelled');
  await wait(5);
  await assert.rejects(fetch(url));
});
