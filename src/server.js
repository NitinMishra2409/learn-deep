import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContent } from './content.js';
import { handleSessions } from './sessions.js';

const publicDir = fileURLToPath(new URL('../public', import.meta.url));

// `root` holds content/ (Tracks, Topics, Problems) and data/ (learner files).
// `now` is injectable so tests can fix "today".
export function createServer(root, { now = () => new Date() } = {}) {
  const contentDir = join(root, 'content');
  return http.createServer(async (req, res) => {
    try {
      if (req.url.startsWith('/api/sessions') || req.url === '/api/today') {
        if (await handleSessions(req, res, root, now) !== false) return;
      }
      if (req.method === 'GET' && req.url === '/api/tracks') {
        return send(res, 200, 'application/json', JSON.stringify(await loadContent(contentDir)));
      }
      if (req.method === 'GET' && req.url === '/') {
        return send(res, 200, 'text/html; charset=utf-8', await readFile(join(publicDir, 'index.html')));
      }
      send(res, 404, 'text/plain', 'Not found');
    } catch (err) {
      console.error(err);
      send(res, 500, 'text/plain', String(err));
    }
  });
}

function send(res, status, type, body) {
  res.writeHead(status, { 'Content-Type': type });
  res.end(body);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  const root = fileURLToPath(new URL('..', import.meta.url));
  // Localhost only: this app is never exposed to the network.
  createServer(root).listen(port, '127.0.0.1', () => console.log(`learn-deep on http://localhost:${port}`));
}
