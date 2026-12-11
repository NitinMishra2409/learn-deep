import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';

// Serves the built single-page app (ADR 0002): hashed assets from `clientDir`
// and the HTML shell for every client route.
//
// Coexistence with the legacy pages (public/index.html, public/problem.html),
// which stay at `/` and `/problem` until the cutover ticket (#44):
//   - spaBase '/app' (default): the SPA lives under /app (/app, /app/tracks/dsa,
//     /app/problem?id=..., /app/review). Legacy pages are untouched.
//   - spaBase '': the SPA takes over /, /tracks/:id, /problem, /review. The cutover
//     is this one default plus deleting public/*.html and their routes.
// Assets always live at /assets/* whatever the base, so one build serves both.
// The shell carries the base in <meta name="learn-deep-base"> for the client router.

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
};

const NOT_BUILT = 'The web client is not built yet. Run "npm run build" (or "npm run dev" for development), then reload.';

export function createSpa({ clientDir: dir, spaBase = '/app' }) {
  const clientDir = resolve(dir);
  const base = spaBase.replace(/\/+$/, '');

  // Returns false when the request is not for the SPA.
  return async function handleSpa(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path.startsWith('/api/') || path.startsWith('/gitea/')) return false;

    if (path.startsWith('/assets/') || path === '/favicon.svg') {
      const file = safeJoin(clientDir, path);
      if (!file) return send(req, res, 404, 'text/plain', 'Not found');
      let body;
      try {
        body = await readFile(file);
      } catch (err) {
        if (err.code === 'ENOENT' || err.code === 'EISDIR') return send(req, res, 404, 'text/plain', 'Not found');
        throw err;
      }
      return send(req, res, 200, TYPES[extname(file)] ?? 'application/octet-stream', body,
        path.startsWith('/assets/') ? { 'Cache-Control': 'public, max-age=31536000, immutable' } : {});
    }

    // Client routes: everything under the base that is not a file request.
    const inBase = base === '' || path === base || path.startsWith(base + '/');
    if (!inBase || extname(path)) return false;
    let html;
    try {
      html = await readFile(join(clientDir, 'index.html'), 'utf8');
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
      return send(req, res, 503, 'text/plain; charset=utf-8', NOT_BUILT);
    }
    html = html.replace(/(<meta name="learn-deep-base" content=")[^"]*(")/, `$1${base}$2`);
    return send(req, res, 200, 'text/html; charset=utf-8', html, { 'Cache-Control': 'no-cache' });
  };
}

function safeJoin(dir, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const file = normalize(join(dir, decoded));
  return file.startsWith(dir + sep) ? file : null;
}

function send(req, res, status, type, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': type, ...headers });
  res.end(req.method === 'HEAD' ? undefined : body);
  return undefined;
}
