import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { validWrongPath } from './wrong-paths.js';

// Learner store (ADR 0001): learner data lives as plain JSON files under data/.
// Attempts: data/attempts/<problem-id>/<attempt-id>.json, one file per Attempt.

// Writes to a temp file next to `file`, then renames over it, so a crash
// mid-write never leaves a half-written file. Use for every learner data write.
export function writeJsonAtomic(file, data) {
  return writeFileAtomic(file, JSON.stringify(data, null, 2) + '\n');
}

export async function writeFileAtomic(file, text, options) {
  await mkdir(dirname(file), { recursive: true });
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, text, options);
    await rename(temp, file);
  } catch (err) {
    await rm(temp, { force: true });
    throw err;
  }
}

// Read-modify-write of one JSON file. Calls for the same file run one at a
// time, so two quick saves (or a save racing another feature's write) never
// lose each other's changes. `change` gets the current data and returns the new.
// `initialValue`, when supplied, is used only if the file is missing.
const queues = new Map();
export function updateJson(file, change, initialValue) {
  const run = (queues.get(file) ?? Promise.resolve()).then(async () => {
    let current;
    try {
      current = JSON.parse(await readFile(file, 'utf8'));
    } catch (err) {
      if (err.code !== 'ENOENT' || initialValue === undefined) throw err;
      current = initialValue;
    }
    const next = await change(current);
    await writeJsonAtomic(file, next);
    return next;
  });
  const settled = run.catch(() => {});
  queues.set(file, settled);
  settled.then(() => { if (queues.get(file) === settled) queues.delete(file); });
  return run;
}

// Thrown for bad requests; the server turns `status` into the HTTP status.
export class LearnerError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const attemptsDir = (dataDir, problemId) => join(dataDir, 'attempts', problemId);
const attemptFile = (dataDir, problemId, attemptId) => join(attemptsDir(dataDir, problemId), `${attemptId}.json`);

// Newest first.
export async function listAttempts(dataDir, problemId) {
  let files;
  try {
    files = await readdir(attemptsDir(dataDir, problemId));
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
  const attempts = await Promise.all(files.filter((f) => f.endsWith('.json'))
    .map(async (f) => JSON.parse(await readFile(join(attemptsDir(dataDir, problemId), f), 'utf8'))));
  return attempts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// A Problem has at most one open Attempt; reopening the Problem resumes it.
export async function startAttempt(dataDir, problemId) {
  if ((await listAttempts(dataDir, problemId)).some((a) => a.status === 'open')) {
    throw new LearnerError(409, 'This Problem already has an open Attempt');
  }
  const now = new Date().toISOString();
  const attempt = {
    id: now.replace(/[:.]/g, '-'),
    problemId,
    status: 'open',
    createdAt: now,
    updatedAt: now,
    closedAt: null,
    firstIdea: '',
    wrongPaths: [],
    workingApproach: '',
    alternativeSolutions: [],
  };
  await writeJsonAtomic(attemptFile(dataDir, problemId, attempt.id), attempt);
  return attempt;
}

// Merges the learner-editable fields in `fields` into the Attempt. Other
// fields in the file (added by other features or the tutor) are kept.
// Feature checks run inside the same serialized update as the save.
export async function saveAttempt(dataDir, problemId, attemptId, fields, beforeSave = () => {}) {
  const problem = checkAttemptFields(fields);
  if (problem) throw new LearnerError(400, problem);
  try {
    return await updateJson(attemptFile(dataDir, problemId, attemptId), async (attempt) => {
      await beforeSave(attempt);
      if (attempt.status === 'closed') checkFollowUp(attempt, fields);
      const now = new Date().toISOString();
      return { ...attempt, ...fields, updatedAt: now, ...(fields.status === 'closed' && { closedAt: now }) };
    });
  } catch (err) {
    if (err.code === 'ENOENT') throw new LearnerError(404, `No Attempt "${attemptId}" on this Problem`);
    throw err;
  }
}

// A closed Attempt is a finished record: after Review the learner may only answer
// follow-up questions, i.e. expand why an existing Wrong Path fails or append new
// Wrong Paths. Existing Wrong Paths keep their description and runner evidence
// (`code`, `failingCase`); nothing is deleted and no other field changes.
// (Closed Fresh Attempts never get here: src/fresh.js refuses every save.)
function checkFollowUp(attempt, fields) {
  const refuse = () => new LearnerError(409,
    'A closed Attempt only accepts follow-ups: a fuller "whyItFails" on an existing Wrong Path, or new Wrong Paths');
  if (Object.keys(fields).some((key) => key !== 'wrongPaths')) throw refuse();
  const before = attempt.wrongPaths ?? [];
  const after = fields.wrongPaths ?? before;
  if (after.length < before.length) throw refuse();
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  before.forEach((old, i) => {
    if (old.description !== after[i].description || !same(old.code, after[i].code) || !same(old.failingCase, after[i].failingCase)) throw refuse();
  });
}

// Returns what is wrong with `fields`, or null.
function checkAttemptFields(fields) {
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return 'Send a JSON object';
  const text = (v) => typeof v === 'string';
  const list = (v, item) => Array.isArray(v) && v.every((x) => x && typeof x === 'object' && item(x));
  const rules = {
    firstIdea: [text, '"firstIdea" must be text'],
    workingApproach: [text, '"workingApproach" must be text'],
    wrongPaths: [(v) => list(v, validWrongPath),
      'Every Wrong Path needs a "description", a non-empty "whyItFails", and only valid optional "code" and "failingCase" fields'],
    alternativeSolutions: [(v) => list(v, (s) => text(s.description)), 'Every Alternative Solution needs a "description"'],
    status: [(v) => v === 'closed', '"status" can only be set to "closed"'],
    outcome: [(v) => v === 'passed' || v === 'failed', '"outcome" must be "passed" or "failed"'],
  };
  for (const [name, value] of Object.entries(fields)) {
    if (!rules[name]) return `"${name}" cannot be changed here`;
    if (!rules[name][0](value)) return rules[name][1];
  }
  if ('outcome' in fields && fields.status !== 'closed') return 'Set "outcome" only when closing an Attempt';
  return null;
}
