import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';

// Serves the built single-page app (ADR 0002): hashed assets from `clientDir`
// and the HTML shell for every client route.
//
// The SPA owns the root routes (/, /tracks/:id, /problem, /review); query strings reach the
// client untouched. The old rollout mount `/app/...` now redirects to the same path at the
// root (308, query kept), so bookmarks made during the rollout keep working. `spaBase` can still
// mount the SPA under another prefix (tests do), in which case no redirect applies.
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

export function createSpa({ clientDir: dir, spaBase = '' }) {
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

    // Rollout mount, retired: /app and /app/... live at the root now.
    if (base === '' && (path === '/app' || path.startsWith('/app/'))) {
      // Collapse leading slashes so /app//host can never become a protocol-relative redirect.
      const target = '/' + path.slice('/app'.length).replace(/^\/+/, '') + new URL(req.url, 'http://localhost').search;
      return send(req, res, 308, 'text/plain; charset=utf-8', `Moved to ${target}`, { Location: target });
    }

    // Client routes: everything under the base that is not a file request.
    const inBase = base === '' || path === base || path.startsWith(base + '/');
    // Dotfiles (/.env, /.git/...) are never client routes: they get the plain 404.
    if (!inBase || extname(path) || path.split('/').some((seg) => seg.startsWith('.'))) return false;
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
