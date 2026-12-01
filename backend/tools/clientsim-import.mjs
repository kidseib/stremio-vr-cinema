import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';

const loopback = '127.0.0.1';
const headers = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store, private',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

export async function serveClientSimLibrary(library, { onLink, signal, port = 8787, ttl = 300_000 }) {
  signal?.throwIfAborted();
  const path = '/v1/library/' + randomBytes(32).toString('hex');
  let payload = JSON.stringify(library);
  let host;
  let deadline;
  let finish;
  const outcome = new Promise(resolve => { finish = resolve; });
  const server = createServer({ requestTimeout: 5000, headersTimeout: 5000, keepAliveTimeout: 1000 }, (req, res) => {
    if (req.headers.host !== host || req.method !== 'GET' || req.url !== path || payload === null ||
        signal?.aborted || performance.now() >= deadline) {
      res.writeHead(404, headers).end('{"error":"unavailable"}');
      return;
    }

    const body = payload;
    payload = null;
    res.once('finish', () => finish('redeemed'));
    res.once('close', () => finish('redeemed'));
    res.writeHead(200, headers).end(body);
  });

  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, loopback, () => {
        server.removeListener('error', reject);
        resolve();
      });
    });
  } catch {
    throw Error('The loopback import server could not bind. Stop the local mock Worker before using ClientSim mode.');
  }

  host = loopback + ':' + server.address().port;
  deadline = performance.now() + ttl;
  const expiry = setTimeout(() => finish('expired'), ttl);
  const cancel = () => finish('cancelled');
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    signal?.throwIfAborted();
    onLink('http://' + host + path);
    return await outcome;
  } finally {
    payload = null;
    clearTimeout(expiry);
    signal?.removeEventListener('abort', cancel);
    await new Promise(resolve => server.close(resolve));
  }
}
