import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

// Content store (ADR 0001): content/<track-id>/track.json and
// content/<track-id>/<topic-id>/topic.json. Folder names are the ids.
// Read fresh on every call so new folders show up without a restart.
// A bad file is skipped and described in `errors`; it never throws.
// `problems` maps Problem id to the full Problem (solution included); only
// summaries go into `tracks`.
export async function loadContent(contentDir) {
  const tracks = [];
  const problems = new Map();
  const errors = [];
  const report = (file, message) => { errors.push(`content/${file}: ${message}`); };
  // Every Topic folder counts as known, so one broken Topic doesn't also
  // show up as an "unknown Topic" error on everything that requires it.
  const topicIds = new Set();

  for (const trackId of await subfolders(contentDir)) {
    const trackFile = `${trackId}/track.json`;
    const track = await readJson(contentDir, trackFile, report);
    if (!track || !check(track, { title: 'string', weight: 'number' }, trackFile, report)) continue;

    const topics = [];
    for (const topicId of await subfolders(join(contentDir, trackId))) {
      topicIds.add(topicId);
      const topicFile = `${trackId}/${topicId}/topic.json`;
      const topic = await readJson(contentDir, topicFile, report);
      if (!topic || !check(topic, { title: 'string', order: 'number' }, topicFile, report)) continue;
      const requires = topic.requires ?? [];
      if (!Array.isArray(requires)) {
        report(topicFile, '"requires" must be a list of Topic ids');
        continue;
      }
      // Mastery checks (see src/mastery.js). Optional; a Topic without them can't be Mastered yet.
      const { breadth = [], depth = [] } = topic;
      const listOf = (v, ...fields) => Array.isArray(v) && v.every((x) => x && fields.every((f) => typeof x[f] === 'string'));
      if (!listOf(breadth, 'problem', 'shape') || !listOf(depth, 'id', 'question')) {
        report(topicFile, '"breadth" must be a list of { problem, shape } and "depth" a list of { id, question }');
        continue;
      }
      const summaries = [];
      for (const file of await jsonFiles(join(contentDir, trackId, topicId, 'problems'))) {
        const problemFile = `${trackId}/${topicId}/problems/${file}`;
        const id = file.slice(0, -'.json'.length);
        const problem = await readJson(contentDir, problemFile, report);
        if (!problem || !check(problem, { title: 'string', kind: 'string', statement: 'string' }, problemFile, report)) continue;
        if (!PROBLEM_KINDS.includes(problem.kind)) {
          report(problemFile, `"kind" must be one of ${PROBLEM_KINDS.join(', ')}`);
          continue;
        }
        if (problems.has(id)) {
          report(problemFile, `Problem id "${id}" is already used by another Problem`);
          continue;
        }
        problems.set(id, { ...problem, id, track: trackId, topic: topicId });
        summaries.push({ id, title: problem.title, kind: problem.kind, ...(typeof problem.batch === 'string' && { batch: problem.batch }) });
      }
      topics.push({ id: topicId, title: topic.title, order: topic.order, requires, breadth, depth, problems: summaries, file: topicFile });
    }
    topics.sort((a, b) => a.order - b.order);
    tracks.push({ id: trackId, title: track.title, weight: track.weight, topics });
  }

  // `requires` may point at a Topic in any Track.
  for (const topic of tracks.flatMap((t) => t.topics)) {
    for (const id of topic.requires) {
      if (!topicIds.has(id)) report(topic.file, `requires unknown Topic "${id}"`);
    }
    delete topic.file;
  }
  return { tracks, errors, problems };
}

export const PROBLEM_KINDS = ['code', 'project', 'drill', 'math'];

export async function findProblem(root, id) {
  return (await loadContent(join(root, 'content'))).problems.get(id);
}

export function learnerVisibleProblem(problem) {
  const { solution, tests, ...visible } = problem;
  return visible;
}

async function readJson(contentDir, file, report) {
  let text;
  try {
    text = await readFile(join(contentDir, file), 'utf8');
  } catch {
    return report(file, 'file is missing');
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    return report(file, `invalid JSON (${err.message})`);
  }
}

function check(obj, fields, file, report) {
  const bad = Object.entries(fields).filter(([name, type]) => typeof obj[name] !== type);
  for (const [name, type] of bad) report(file, `"${name}" is missing or not a ${type}`);
  return bad.length === 0;
}

async function jsonFiles(dir) {
  return (await entries(dir)).filter((e) => e.isFile() && e.name.endsWith('.json')).map((e) => e.name).sort();
}

async function subfolders(dir) {
  return (await entries(dir)).filter((e) => e.isDirectory()).map((e) => e.name).sort();
}

async function entries(dir) {
  try {
    return await readdir(dir, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') return []; // folder not created yet
    throw err;
  }
}
