import { LearnerError } from './learner.js';

export function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

export async function readBody(req, { limit = Infinity } = {}) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new LearnerError(413, 'Request body is too large');
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new LearnerError(400, 'Body must be JSON');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new LearnerError(400, 'Send a JSON object');
  return body;
}
