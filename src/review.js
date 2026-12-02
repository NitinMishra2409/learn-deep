import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { listAttempts } from './learner.js';

// Tutor file edits are read on every request, including Attempts whose content was removed.
export async function handleReview(req, res, root) {
  if (req.method !== 'GET' || new URL(req.url, 'http://localhost').pathname !== '/api/review') return false;
  let folders;
  try {
    folders = await readdir(join(root, 'data', 'attempts'), { withFileTypes: true });
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    folders = [];
  }
  const attempts = [];
  for (const folder of folders.filter((entry) => entry.isDirectory())) {
    for (const attempt of await listAttempts(join(root, 'data'), folder.name)) {
      if (attempt.reviewed !== true) attempts.push({ problemId: folder.name, attemptId: attempt.id });
    }
  }
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ count: attempts.length, attempts }));
}
