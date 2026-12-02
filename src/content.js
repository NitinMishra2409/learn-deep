import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

// Content store (ADR 0001): content/<track-id>/track.json and
// content/<track-id>/<topic-id>/topic.json. Folder names are the ids.
// Read fresh on every call so new folders show up without a restart.
// A bad file is skipped and described in `errors`; it never throws.
export async function loadContent(contentDir) {
  const tracks = [];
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
      topics.push({ id: topicId, title: topic.title, order: topic.order, requires, file: topicFile });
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
  return { tracks, errors };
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

async function subfolders(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') return []; // no content/ folder yet
    throw err;
  }
  return entries.filter((e) => e.isDirectory()).map((e) => e.name).sort();
}
