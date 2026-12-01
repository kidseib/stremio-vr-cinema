import assert from 'node:assert/strict';
import { test } from 'node:test';
import { probeDeviceLink, rehearseDeviceLink } from '../tools/stremio-device.mjs';

const link = 'https://link.stremio.com/FAKE';
const create = 'https://link.stremio.com/api/v2/create?type=Create';
const read = 'https://link.stremio.com/api/v2/read?type=Read&code=FAKE';
const meta = 'https://api.strem.io/api/datastoreMeta';
const get = 'https://api.strem.io/api/datastoreGet';
const logout = 'https://api.strem.io/api/logout';
const fakeKey = 'synthetic-test-device-key';
const ready = { result: { authKey: fakeKey } };
const pending = { error: { code: 101 } };
const created = { result: { code: 'FAKE', link, success: true } };
const success = { result: { success: true } };

function stubClient(steps) {
  const calls = [];
  return {
    calls,
    fetcher: async (url, options) => {
      calls.push({ url, options });
      const response = steps[calls.length - 1];
      if (url !== response?.url) return new Response(null, { status: 500 });
      return response.reply ?? Response.json(response.body);
    },
  };
}

test('official probe only creates an anonymous link and confirms pending code 101', async () => {
  const client = stubClient([{ url: create, body: created }, { url: read, body: pending }]);
  await probeDeviceLink(client.fetcher);
  assert.deepEqual(client.calls.map(call => call.url), [create, read]);
  assert.ok(client.calls.every(call => call.options.method === 'GET' && call.options.redirect === 'error'));
});

test('rejects foreign login URLs and never requests the foreign host', async () => {
  const client = stubClient([{ url: create, body: { result: { code: 'FAKE', link: 'https://example.net/FAKE' } } }]);
  await assert.rejects(probeDeviceLink(client.fetcher), /recognized device link/);
  assert.equal(client.calls.length, 1);
});

test('approval yields a bounded library projection with only curated media IDs, then logs out', async () => {
  const libraryIds = Array.from({ length: 35 }, (_, index) => ['tt' + (index + 1), index + 1]);
  const row = (_id, name, extras = {}) => ({ _id, name, type: 'movie', removed: false, temp: false, ...extras });
  const client = stubClient([
    { url: create, body: created }, { url: read, body: pending }, { url: read, body: ready },
    { url: meta, body: { result: [...libraryIds, ['tt1254207', 0], ['tt1727587', 1], ['tt35', -1]] } },
    { url: get, body: { result: [
      row('tt1254207', 'Big Buck Bunny\u0000', { state: { timeOffset: 1 }, poster: 'https://example.net/secret' }),
      row('tt1727587', 'Sintel'),
      row('tt35', 'Private series', { type: 'series' }),
      row('tt34', 'Removed', { removed: true }), row('tt33', 'Temporary', { temp: true }),
      row('tt1', 'Not requested'), row('ttOutside', 'Not requested either'),
    ] } },
    { url: logout, body: success },
  ]);
  const links = [];
  const result = await rehearseDeviceLink({ fetcher: client.fetcher, onLink: value => links.push(value), wait: async () => {} });
  assert.deepEqual(links, [link]);
  assert.deepEqual(result, {
    version: 1, cacheSeconds: 900, items: [
      { title: 'Sintel', description: 'Available for shared playback: Sintel trailer', mediaId: 'sintel' },
      { title: 'Big Buck Bunny', description: 'Available for shared playback: Big Buck Bunny trailer', mediaId: 'bbb' },
      { title: 'Private series', description: '', mediaId: null },
    ],
  });
  assert.deepEqual(client.calls.map(call => call.url), [create, read, read, meta, get, logout]);
  const posts = client.calls.filter(call => call.options.method === 'POST').map(call => JSON.parse(call.options.body));
  assert.deepEqual(posts[0], { authKey: fakeKey, collection: 'libraryItem' });
  assert.equal(posts[1].ids.length, 32);
  assert.deepEqual(posts[1].ids.slice(0, 3), ['tt1727587', 'tt1254207', 'tt35']);
  assert.equal(posts[1].all, false);
  assert.deepEqual(posts[2], { type: 'Logout', authKey: fakeKey });
  assert.ok(client.calls.every(call => call.options.cache === 'no-store'));
});

test('an approval timeout stops polling and performs no account operations', async () => {
  const client = stubClient([{ url: create, body: created }]);
  let now = 0;
  await assert.rejects(rehearseDeviceLink({
    fetcher: client.fetcher, onLink() {}, wait: async () => { now += 180_000; }, clock: () => now,
  }), /approval timed out/);
  assert.deepEqual(client.calls.map(call => call.url), [create]);
});

test('logout is attempted even if the authenticated response is unsafe', async () => {
  const client = stubClient([
    { url: create, body: created }, { url: read, body: ready },
    { url: meta, reply: new Response('x'.repeat(2 * 1024 * 1024 + 1)) },
    { url: logout, body: success },
  ]);
  await assert.rejects(rehearseDeviceLink({ fetcher: client.fetcher, onLink() {}, wait: async () => {} }),
    /unavailable or invalid response/);
  assert.equal(client.calls.at(-1).url, logout);
});

test('an unconfirmed logout prevents handing off a projected library', async () => {
  const client = stubClient([
    { url: create, body: created }, { url: read, body: ready }, { url: meta, body: { result: [] } },
    { url: logout, body: { error: { code: 123, message: 'synthetic private error' } } },
  ]);
  await assert.rejects(rehearseDeviceLink({ fetcher: client.fetcher, onLink() {}, wait: async () => {} }),
    /did not confirm test-session logout/);
});

test('an unexpected probe approval immediately closes the session and reads no library', async () => {
  const client = stubClient([
    { url: create, body: created }, { url: read, body: ready }, { url: logout, body: success },
  ]);
  await assert.rejects(probeDeviceLink(client.fetcher), /expected an unapproved device link/);
  assert.deepEqual(client.calls.map(call => call.url), [create, read, logout]);
});
