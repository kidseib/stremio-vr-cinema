import { setTimeout as sleep } from 'node:timers/promises';
import media from '../../contracts/v1/media.json' with { type: 'json' };

const linkOrigin = 'https://link.stremio.com';
const apiOrigin = 'https://api.strem.io';
const stremioMedia = new Map(media.map(entry => [entry.stremioId, entry]));
const maxEntries = 32;
const maxBytes = 2 * 1024 * 1024;
const pollInterval = 5000;
const approvalWindow = 3 * 60 * 1000;

async function requestJson(fetcher, url, body) {
  try {
    const reply = await fetcher(url, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Accept': 'application/json', 'Content-Type': 'application/json' } : { 'Accept': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (!reply.ok || !reply.body) throw Error();
    const chunks = [];
    let size = 0;
    for await (const chunk of reply.body) {
      size += chunk.length;
      if (size > maxBytes) throw Error();
      chunks.push(chunk);
    }
    const envelope = JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
    if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) throw Error();
    return envelope;
  } catch {
    throw Error('Stremio returned an unavailable or invalid response.');
  }
}

async function startLink(fetcher) {
  const { result } = await requestJson(fetcher, linkOrigin + '/api/v2/create?type=Create');
  if (typeof result?.code !== 'string' || !/^[a-z0-9]{4,12}$/i.test(result.code) ||
      result.link !== linkOrigin + '/' + result.code) {
    throw Error('Stremio did not provide a recognized device link.');
  }
  return { code: result.code, link: result.link };
}

async function readLink(fetcher, code) {
  const { result, error } = await requestJson(fetcher, linkOrigin + '/api/v2/read?type=Read&code=' + encodeURIComponent(code));
  if (error?.code === 101 && !result) return null;
  if (error || typeof result?.authKey !== 'string' || !result.authKey || result.authKey.length > 2048)
    throw Error('Stremio did not return a device session.');
  return result.authKey;
}

export async function probeDeviceLink(fetcher = fetch) {
  const { code } = await startLink(fetcher);
  const unexpectedKey = await readLink(fetcher, code);
  if (unexpectedKey) {
    if (!await revoke(fetcher, unexpectedKey)) throw Error('Stremio could not close an unexpected probe session.');
    throw Error('The probe expected an unapproved device link.');
  }
}

function sampleIds(metadata) {
  if (!Array.isArray(metadata)) throw Error('Stremio did not return library metadata.');
  const entries = new Map();
  for (const row of metadata) {
    if (!Array.isArray(row) || typeof row[0] !== 'string' || row[0].length > 128 || !row[0] ||
        !Number.isFinite(row[1])) continue;
    const [id, time] = row;
    entries.set(id, Math.max(entries.get(id) ?? -Infinity, time));
  }
  return [...entries]
    .sort(([firstId, firstTime], [secondId, secondTime]) =>
      Number(stremioMedia.has(secondId)) - Number(stremioMedia.has(firstId)) || secondTime - firstTime)
    .slice(0, maxEntries)
    .map(([id]) => id);
}

async function loadLibrary(fetcher, authKey) {
  const { result: metadata } = await requestJson(fetcher, apiOrigin + '/api/datastoreMeta', {
    authKey, collection: 'libraryItem',
  });
  const ids = sampleIds(metadata);
  if (!ids.length) return { version: 1, cacheSeconds: 900, items: [] };

  const { result } = await requestJson(fetcher, apiOrigin + '/api/datastoreGet', {
    authKey, collection: 'libraryItem', ids, all: false,
  });
  if (!Array.isArray(result)) throw Error('Stremio did not return library entries.');

  const rows = new Map();
  const requested = new Set(ids);
  for (const row of result) {
    if (requested.has(row?._id) && !rows.has(row._id)) rows.set(row._id, row);
  }
  const items = [];
  for (const id of ids) {
    const row = rows.get(id);
    if (!row || row.removed !== false || row.temp !== false || typeof row.name !== 'string' ||
        (row.type !== 'movie' && row.type !== 'series')) continue;
    const title = row.name.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().slice(0, 120).replace(/[\uD800-\uDBFF]$/u, '');
    if (!title) continue;
    const approved = row.type === 'movie' ? stremioMedia.get(id) : null;
    items.push({ title, description: approved ? 'Available for shared playback: ' + approved.title : '',
      mediaId: approved?.id ?? null });
  }
  return { version: 1, cacheSeconds: 900, items };
}

async function revoke(fetcher, authKey) {
  try {
    const { result, error } = await requestJson(fetcher, apiOrigin + '/api/logout', { type: 'Logout', authKey });
    return result?.success === true && !error;
  } catch {
    return false;
  }
}

export async function rehearseDeviceLink({
  onLink, signal, fetcher = fetch, wait = sleep, clock = Date.now,
}) {
  signal?.throwIfAborted();
  const { code, link } = await startLink(fetcher);
  signal?.throwIfAborted();
  onLink(link);
  const deadline = clock() + approvalWindow;
  let authKey = null;
  while (clock() < deadline) {
    await wait(pollInterval, undefined, { signal });
    if (clock() >= deadline) break;
    authKey = await readLink(fetcher, code);
    if (authKey) break;
  }
  if (!authKey) throw Error('Device-link approval timed out.');

  let library;
  try {
    signal?.throwIfAborted();
    library = await loadLibrary(fetcher, authKey);
    signal?.throwIfAborted();
  } finally {
    const revoked = await revoke(fetcher, authKey);
    authKey = null;
    if (!revoked) {
      throw Error('Stremio did not confirm test-session logout. Review the account’s active sessions.');
    }
  }
  return library;
}
