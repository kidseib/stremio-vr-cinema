import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../src/worker.js';

const origin = 'http://127.0.0.1:8787';
const migration = await readFile(new URL('../migrations/0001_imports.sql', import.meta.url), 'utf8');
const loadContract = async (name) => JSON.parse(await readFile(new URL('../../contracts/v1/' + name, import.meta.url)));

function makeService(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(migration);

  const DB = {
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      return {
        bind(...values) {
          return {
            async first() { return statement.get(...values) ?? null; },
            async run() { return statement.run(...values); },
          };
        },
      };
    },
    async batch(statements) {
      return Promise.all(statements.map(statement => statement.run()));
    },
  };

  const env = { PUBLIC_ORIGIN: origin, DB };
  const get = (path, method = 'GET') => worker.fetch(new Request(new URL(path, origin), { method }), env);
  const post = (path, data, requestOrigin = origin) => worker.fetch(new Request(origin + path, {
    method: 'POST',
    headers: { 'Origin': requestOrigin, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }), env);
  const issue = async account => {
    const reply = await post('/v1/imports', { account });
    assert.equal(reply.status, 201);
    assert.match(reply.headers.get('Cache-Control'), /no-store/);
    const data = await reply.json();
    assert.equal(data.expiresIn, 300);
    assert.match(data.url, /^http:\/\/127\.0\.0\.1:8787\/v1\/library\/[a-f0-9]{64}$/);
    return data.url;
  };

  return { sqlite, env, get, post, issue };
}

test('two players get distinct private payloads; only one racing GET can spend a ticket', async t => {
  const { sqlite, get, issue } = makeService(t);
  const [alex, sam] = await Promise.all([issue('alex'), issue('sam')]);
  assert.notEqual(alex, sam);
  const digests = sqlite.prepare('SELECT digest FROM imports').all();
  assert.equal(digests.length, 2);
  assert.ok(digests.every(row => !alex.includes(row.digest) && !sam.includes(row.digest)));
  assert.equal((await get(alex, 'HEAD')).status, 404);
  const [first, second, other] = await Promise.all([get(alex), get(alex), get(sam)]);
  assert.deepEqual([first.status, second.status].sort(), [200, 404]);
  const valid = first.ok ? first : second;
  assert.match(valid.headers.get('Cache-Control'), /no-store/);
  assert.deepEqual(await valid.json(), await loadContract('fixtures/alex.json'));
  assert.deepEqual(await other.json(), await loadContract('fixtures/sam.json'));
  assert.equal((await get(sam)).status, 404);
});

test('unknown, expired, and revoked tickets have the same response; cleanup removes expired rows', async t => {
  const { sqlite, env, get, post, issue } = makeService(t);
  const revoked = await issue('alex');
  const expired = await issue('sam');
  assert.equal((await post('/v1/revoke', { ticket: revoked.split('/').pop() })).status, 204);
  assert.equal((await post('/v1/revoke', { ticket: revoked.split('/').pop() })).status, 204);
  sqlite.prepare('UPDATE imports SET expires_at = 0').run();
  for (const link of [revoked, expired, '/v1/library/' + '0'.repeat(64)]) {
    const reply = await get(link);
    assert.equal(reply.status, 404);
    assert.deepEqual(await reply.json(), { error: 'unavailable' });
  }
  await worker.scheduled({ scheduledTime: Date.now() + 3600_000 }, env);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM imports').get().n, 0);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM issue_rate').get().n, 0);
});

test('issue rate counts concurrent requests and resets next minute', async t => {
  const { sqlite, post } = makeService(t);
  const now = Math.floor(Date.now() / 60_000) * 60_000;
  const time = t.mock.method(Date, 'now', () => now);
  const responses = await Promise.all(Array.from({ length: 11 }, () => post('/v1/imports', { account: 'alex' })));
  assert.equal(responses.filter(reply => reply.status === 201).length, 8);
  assert.equal(responses.filter(reply => reply.status === 429).length, 3);
  assert.equal(responses.find(reply => reply.status === 429).headers.get('Retry-After'), '60');
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM imports').get().n, 8);
  time.mock.mockImplementation(() => now + 60_000);
  assert.equal((await post('/v1/imports', { account: 'sam' })).status, 201);
});

test('rejects cross-origin requests, malformed payloads, and URL injection', async t => {
  const { sqlite, get, post, env } = makeService(t);
  assert.equal((await post('/v1/imports', { account: 'alex' }, 'https://example.net')).status, 400);
  for (const payload of [{ account: '' }, { account: 'constructor' }, { account: 'a'.repeat(300) },
    { account: 'alex', url: 'http://127.0.0.1/' }, { url: 'https://example.net/' }, ['alex']]) {
    assert.equal((await post('/v1/imports', payload)).status, 400);
  }
  const malformed = new Request(origin + '/v1/imports', {
    method: 'POST',
    headers: { 'Origin': origin, 'Content-Type': 'application/json' },
    body: '{',
  });
  assert.equal((await worker.fetch(malformed, env)).status, 400);
  assert.equal((await get('/v1/library/' + 'f'.repeat(64) + '?forward=http://127.0.0.1')).status, 404);
  assert.equal((await get('https://example.net/v1/library/' + 'f'.repeat(64))).status, 404);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM imports').get().n, 0);
});

test('pairing page requires no storage, and storage errors return a generic 503', async t => {
  const { get, post, env } = makeService(t);
  env.DB = { prepare() { throw Error('sensitive storage error'); } };
  const page = await get('/');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/);
  assert.equal(page.headers.get('Referrer-Policy'), 'no-referrer');
  assert.match(await page.text(), /<script src="\/pair.js" defer>/);
  const js = await get('/pair.js');
  assert.match(js.headers.get('Content-Type'), /text\/javascript/);
  const script = await js.text();
  assert.doesNotThrow(() => new Function(script));
  const reply = await post('/v1/imports', { account: 'sam' });
  assert.equal(reply.status, 503);
  assert.deepEqual(await reply.json(), { error: 'temporarily_unavailable' });

});

test('library contract exposes only catalog IDs and points to unique credential-free HTTPS media', async () => {
  const media = await loadContract('media.json');
  const ids = new Set(media.map(item => item.id));
  assert.equal(ids.size, media.length);
  assert.equal(new Set(media.map(item => item.url)).size, media.length);
  assert.ok(media.length > 1 && media.length <= 32);
  for (const item of media) {
    const url = new URL(item.url);
    assert.equal(url.protocol, 'https:');
    assert.equal(url.username + url.password + url.search + url.hash, '');
    assert.ok(item.title && item.credit);
  }
  for (const account of ['alex', 'sam']) {
    const library = await loadContract('fixtures/' + account + '.json');
    assert.deepEqual(Object.keys(library).sort(), ['cacheSeconds', 'items', 'version']);
    assert.equal(library.version, 1);
    assert.ok(library.cacheSeconds > 0 && library.cacheSeconds <= 900);
    assert.ok(library.items.length <= 32);
    for (const item of library.items) {
      assert.deepEqual(Object.keys(item).sort(), ['description', 'mediaId', 'title']);
      assert.ok(item.mediaId === null || ids.has(item.mediaId));
      assert.ok(item.title.length > 0 && item.title.length <= 120 && item.description.length <= 300);
    }
  }
});

test('public redirects are stable, storage-independent, and reject arbitrary targets', async t => {
  const { get, post, env } = makeService(t);
  env.DB = { prepare() { assert.fail('Public redirects must never access the database'); } };

  const cases = [
    ['/v1/media/bbb/1', 'https://media.w3.org/2010/05/bunny/trailer.mp4'],
    ['/v1/media/sintel/1', 'https://media.w3.org/2010/05/sintel/trailer.mp4'],
  ];
  for (const [path, target] of cases) {
    for (const method of ['GET', 'HEAD']) {
      const reply = await get(path, method);
      assert.equal(reply.status, 302);
      assert.equal(reply.headers.get('Location'), target);
      assert.match(reply.headers.get('Cache-Control'), /no-store/);
      assert.equal(await reply.text(), '');
    }
  }
  for (const path of ['/v1/media/bbb/2', '/v1/media/bbb/1?url=https://example.net', '/v1/media/unknown/1']) {
    assert.equal((await get(path)).status, 404);
  }
  assert.equal((await post('/v1/media/bbb/1', { url: 'https://example.net' })).status, 404);
});
