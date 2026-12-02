import { randomUUID } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LearnerError, updateJson } from './learner.js';

// Photos of paper work on an Attempt (mainly maths). Stored next to the
// Attempt as data/attempts/<problem-id>/<attempt-id>-<uuid>.<ext> and listed
// by filename in the Attempt's "photos". Photos are learner data: committed to git.
const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'image/webp': 'webp' };
const MAX_BYTES = 10 * 1024 * 1024;

// Photo routes. Returns false when the request is not ours.
//   POST /api/problems/<id>/attempts/<id>/photos         raw image body -> the updated Attempt
//   GET  /api/problems/<id>/attempts/<id>/photos/<name>  the image
export async function handlePhotos(req, res, dataDir) {
  const path = new URL(req.url, 'http://localhost').pathname;
  const m = path.match(/^\/api\/problems\/([\w-]+)\/attempts\/([\w-]+)\/photos(?:\/([^/]+))?$/);
  if (!m) return false;
  const [, problemId, attemptId, name] = m;
  const dir = join(dataDir, 'attempts', problemId);
  const attemptFile = join(dir, `${attemptId}.json`);

  if (req.method === 'POST' && !name) {
    const type = (req.headers['content-type'] ?? '').split(';')[0].trim();
    if (!TYPES[type]) throw new LearnerError(415, `Photo must be one of ${Object.keys(TYPES).join(', ')}`);
    const bytes = await readImage(req);
    const file = `${attemptId}-${randomUUID()}.${TYPES[type]}`;
    const temp = join(dir, `${file}.tmp`);
    try {
      await writeFile(temp, bytes, { flag: 'wx' }); // fails if the Attempt's folder doesn't exist
      const attempt = await updateJson(attemptFile, (a) => ({ ...a, photos: [...(a.photos ?? []), file], updatedAt: new Date().toISOString() }));
      await rename(temp, join(dir, file));
      return json(res, 201, attempt);
    } catch (err) {
      await rm(temp, { force: true });
      if (err.code === 'ENOENT') throw new LearnerError(404, `No Attempt "${attemptId}" on this Problem`);
      throw err;
    }
  }

  if (req.method === 'GET' && name) {
    // Only filenames recorded on this Attempt are served, so no path can escape data/.
    let attempt;
    try {
      attempt = JSON.parse(await readFile(attemptFile, 'utf8'));
    } catch (err) {
      if (err.code === 'ENOENT') throw new LearnerError(404, 'No such photo');
      throw err;
    }
    if (!(attempt.photos ?? []).includes(name)) throw new LearnerError(404, 'No such photo');
    const type = Object.keys(TYPES).find((t) => name.endsWith(`.${TYPES[t]}`));
    res.writeHead(200, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' });
    return res.end(await readFile(join(dir, name)));
  }

  return false;
}

async function readImage(req) {
  if (Number(req.headers['content-length']) > MAX_BYTES) throw new LearnerError(413, 'Photo is larger than 10 MB');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new LearnerError(413, 'Photo is larger than 10 MB');
    chunks.push(chunk);
  }
  if (!size) throw new LearnerError(400, 'Photo is empty');
  return Buffer.concat(chunks);
}

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}
