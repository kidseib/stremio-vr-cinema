import assert from 'node:assert/strict';

const origin = 'http://127.0.0.1:8787';
const post = (path, body) => fetch(origin + path, {
  method: 'POST',
  headers: { Origin: origin, 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
const issue = async account => {
  const response = await post('/v1/imports', { account });
  assert.equal(response.status, 201);
  return (await response.json()).url;
};

assert.equal((await fetch(origin)).status, 200);

const [alex, sam] = await Promise.all([issue('alex'), issue('sam')]);
const spends = await Promise.all([fetch(alex), fetch(alex), fetch(sam)]);
assert.deepEqual(spends.slice(0, 2).map(response => response.status).sort(), [200, 404]);
const alexLibrary = await spends.slice(0, 2).find(response => response.ok).json();
assert.equal(alexLibrary.items[0].mediaId, 'bbb');
assert.equal(spends[2].status, 200);
assert.equal((await spends[2].json()).items[0].mediaId, 'sintel');

const revoked = await issue('sam');
assert.equal((await post('/v1/revoke', { ticket: revoked.split('/').pop() })).status, 204);
assert.equal((await fetch(revoked)).status, 404);
const redirect = await fetch(origin + '/v1/media/bbb/1', { redirect: 'manual' });
assert.equal(redirect.status, 302);
assert.equal(redirect.headers.get('Location'), 'https://media.w3.org/2010/05/bunny/trailer.mp4');
assert.equal((await fetch(origin + '/v1/media/bbb/1?url=https://example.net')).status, 404);
console.log('Local Worker passed public media redirect routing.');
console.log('Local Worker/D1 passed distinct library imports, concurrent one-use redemption, and revocation.');
