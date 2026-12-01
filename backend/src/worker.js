import alex from '../../contracts/v1/fixtures/alex.json' with { type: 'json' };
import sam from '../../contracts/v1/fixtures/sam.json' with { type: 'json' };
import media from '../../contracts/v1/media.json' with { type: 'json' };
import { pairingPage, pairingScript } from './pairing.js';

const libraries = new Map([['alex', alex], ['sam', sam]]);
const publicRedirects = new Map(media.map(entry => [entry.redirectPath, entry.url]));
const ticketPattern = /^[0-9a-f]{64}$/;
const libraryRoute = /^\/v1\/library\/([0-9a-f]{64})$/;
const lifetime = 300;
const issueLimit = 8;
const headers = {
  'Cache-Control': 'no-store, private',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

function respond(body, status = 200, type = 'text/plain; charset=utf-8', extra = {}) {
  return new Response(body, { status, headers: { ...headers, 'Content-Type': type, ...extra } });
}

function json(value, status = 200, extra) {
  return respond(JSON.stringify(value), status, 'application/json; charset=utf-8', extra);
}

async function readPost(request, origin) {
  if (request.headers.get('Origin') !== origin ||
      request.headers.get('Content-Type')?.split(';')[0] !== 'application/json' ||
      !request.body) return null;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(256);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.length > bytes.length) {
        await reader.cancel();
        return null;
      }
      bytes.set(value, length);
      length += value.length;
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length)));
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

function hex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function sha256(value) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));
}

async function rateBucket(secret, source) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(source))));
}

async function claimIssue(db, bucket, window) {
  return db.prepare(`
    INSERT INTO issue_rate (bucket, window, count) VALUES (?, ?, 1)
    ON CONFLICT (bucket) DO UPDATE SET
      count = CASE WHEN issue_rate.window = excluded.window THEN issue_rate.count + 1 ELSE 1 END,
      window = excluded.window
    WHERE issue_rate.window < excluded.window OR
      (issue_rate.window = excluded.window AND issue_rate.count < ?)
    RETURNING count
  `).bind(bucket, window, issueLimit).first();
}

function rateLimitKey(env) {
  if (env.RATE_LIMIT_KEY && env.RATE_LIMIT_KEY.length >= 32) return env.RATE_LIMIT_KEY;
  if (env.PUBLIC_ORIGIN === 'http://127.0.0.1:8787') return 'local development only';
  throw new Error('Missing rate limit key');
}

async function route(request, env) {
  const url = new URL(request.url);
  const now = Math.floor(Date.now() / 1000);
  if (url.origin !== env.PUBLIC_ORIGIN || url.search) return json({ error: 'not_found' }, 404);
  if (request.method === 'GET' || request.method === 'HEAD') {
    const target = publicRedirects.get(url.pathname);
    if (target) return respond(null, 302, 'text/plain; charset=utf-8', { Location: target });
  }
  if (request.method === 'GET') {
    if (url.pathname === '/') return respond(pairingPage, 200, 'text/html; charset=utf-8');
    if (url.pathname === '/pair.js') return respond(pairingScript, 200, 'text/javascript; charset=utf-8');

    const match = libraryRoute.exec(url.pathname);
    if (match) {
      const row = await env.DB.prepare(
        'DELETE FROM imports WHERE digest = ? AND expires_at > ? RETURNING account',
      ).bind(await sha256(match[1]), now).first();
      return row ? json(libraries.get(row.account)) : json({ error: 'unavailable' }, 404);
    }
  }
  if (request.method === 'POST' && (url.pathname === '/v1/imports' || url.pathname === '/v1/revoke')) {
    const body = await readPost(request, env.PUBLIC_ORIGIN);
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 1) {
      return json({ error: 'invalid_request' }, 400);
    }
    if (url.pathname === '/v1/revoke') {
      if (typeof body.ticket !== 'string' || !ticketPattern.test(body.ticket)) {
        return json({ error: 'invalid_request' }, 400);
      }
      await env.DB.prepare('DELETE FROM imports WHERE digest = ?').bind(await sha256(body.ticket)).run();
      return respond(null, 204);
    }
    if (!libraries.has(body.account)) return json({ error: 'invalid_request' }, 400);
    const source = request.headers.get('CF-Connecting-IP') || 'local';
    const bucket = await rateBucket(rateLimitKey(env), source);
    if (!await claimIssue(env.DB, bucket, Math.floor(now / 60))) {
      return json({ error: 'rate_limited' }, 429, { 'Retry-After': String(60 - now % 60) });
    }

    const ticket = hex(crypto.getRandomValues(new Uint8Array(32)));
    await env.DB.prepare('INSERT INTO imports (digest, account, expires_at) VALUES (?, ?, ?)')
      .bind(await sha256(ticket), body.account, now + lifetime).run();
    return json({ url: url.origin + '/v1/library/' + ticket, expiresIn: lifetime }, 201);
  }
  return json({ error: 'not_found' }, 404);
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch {
      return json({ error: 'temporarily_unavailable' }, 503, { 'Retry-After': '60' });
    }
  },

  async scheduled(event, env) {
    const now = Math.floor(event.scheduledTime / 1000);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM imports WHERE expires_at <= ?').bind(now),
      env.DB.prepare('DELETE FROM issue_rate WHERE window < ?').bind(Math.floor(now / 60) - 2),
    ]);
  },
};
