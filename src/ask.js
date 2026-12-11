import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { LearnerError, listAttempts, writeFileAtomic, writeJsonAtomic } from './learner.js';
import { assertProblemUnlocked, loadProgress } from './progress.js';
import { solutionMissing } from './solution.js';
import { json, readBody, readRaw } from './http.js';

const keyNames = { sarvam: 'SARVAM_API_KEY', claude: 'ANTHROPIC_API_KEY', nvidia: 'NVIDIA_API_KEY' };

// Ignore inherited keys: Ask credentials come only from this root's .env.
function configuration(root) {
  const names = ['ASK_PROVIDER', 'DEEPGRAM_API_KEY', ...Object.values(keyNames)];
  const previous = names.map((name) => process.env[name]);
  try {
    for (const name of names) delete process.env[name];
    try {
      process.loadEnvFile(join(root, '.env'));
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    const provider = process.env.ASK_PROVIDER || 'sarvam';
    return { provider, key: keyNames[provider] && process.env[keyNames[provider]], voiceKey: process.env.DEEPGRAM_API_KEY };
  } finally {
    names.forEach((name, i) => {
      if (previous[i] === undefined) delete process.env[name];
      else process.env[name] = previous[i];
    });
  }
}

// Voice input: the browser's recording goes through the server so the Deepgram key never reaches it.
async function transcribeWith(voiceKey, askFetch, req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Use POST to transcribe' });
  if (!voiceKey) return json(res, 200, { enabled: false });
  const type = req.headers['content-type'] ?? '';
  if (!/^audio\/[\w.+-]+/.test(type)) throw new LearnerError(400, 'Send audio to transcribe');
  const audio = await readRaw(req, { limit: 10 * 1024 * 1024 });
  if (audio.length === 0) throw new LearnerError(400, 'The recording is empty');
  let transcript;
  try {
    const response = await askFetch('https://api.deepgram.com/v1/listen?model=nova-3&smart_format=true', {
      method: 'POST',
      headers: { Authorization: `Token ${voiceKey}`, 'Content-Type': type },
      body: audio,
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error('Provider rejected request');
    transcript = (await response.json()).results.channels[0].alternatives[0].transcript;
    if (typeof transcript !== 'string') throw new Error('No transcript');
  } catch {
    // Provider errors may contain credentials; never forward or log them.
    throw new LearnerError(502, 'Voice input is unavailable. Please try again.');
  }
  return json(res, 200, { enabled: true, transcript });
}

async function readOptional(file) {
  try {
    return await readFile(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

// Ask setup from the SPA. Key values go into root/.env and never come back out.
// JSON-only, so another site's form or simple fetch can't post here without a CORS preflight.
async function saveSettings(root, req) {
  if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) throw new LearnerError(415, 'Send Ask settings as JSON');
  const body = await readBody(req, { limit: 4096 });
  if (body.skip === true) return writeJsonAtomic(join(root, 'data', 'ask-setup.json'), { skipped: true });
  // Unquoted .env values: no whitespace, quotes, # or backslashes, so the line parses back unchanged.
  const valid = (key) => typeof key === 'string' && /^[^\s#'"`\\]{1,500}$/.test(key.trim());
  const { provider, key, deepgramKey } = body;
  if (!Object.hasOwn(keyNames, provider)) throw new LearnerError(400, 'Choose Sarvam, Claude or NVIDIA');
  if (!valid(key) || (deepgramKey !== undefined && !valid(deepgramKey))) {
    throw new LearnerError(400, 'Keys must be one line of text with no spaces');
  }
  const set = { ASK_PROVIDER: provider, [keyNames[provider]]: key.trim() };
  if (deepgramKey !== undefined) set.DEEPGRAM_API_KEY = deepgramKey.trim();
  const file = join(root, '.env');
  const old = ((await readOptional(file)) ?? '').replace(/\n+$/, '');
  const kept = (old ? old.split('\n') : [])
    .filter((line) => !Object.hasOwn(set, line.match(/^\s*(?:export\s+)?([\w.-]+)\s*=/)?.[1]));
  await writeFileAtomic(file, [...kept, ...Object.entries(set).map(([k, v]) => `${k}=${v}`)].join('\n') + '\n', { mode: 0o600 });
}

// One atomic file per exchange avoids a shared log read-modify-write race.
export function createAsk(root, { now, askFetch = fetch }) {
  let provider, key, voiceKey, enabled, voice;
  const load = () => {
    ({ provider, key, voiceKey } = configuration(root));
    enabled = Boolean(key);
    voice = Boolean(enabled && voiceKey);
  };
  load();
  const logDir = join(root, 'data', 'ask');
  const settings = async () => ({
    provider, hasKey: enabled, hasVoiceKey: Boolean(voiceKey),
    skipped: Boolean(JSON.parse(await readOptional(join(root, 'data', 'ask-setup.json')) ?? '{}').skipped),
  });
  async function history(problemId) {
    let files;
    try {
      files = await readdir(logDir);
    } catch (err) {
      if (err.code === 'ENOENT') return [];
      throw err;
    }
    const exchanges = await Promise.all(files.filter((f) => f.endsWith('.json'))
      .map(async (f) => JSON.parse(await readFile(join(logDir, f), 'utf8'))));
    return exchanges.filter((e) => e.problemId === problemId).sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  }
  return async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/api/ask/settings') {
      if (req.method === 'POST') {
        await saveSettings(root, req);
        load();
      } else if (req.method !== 'GET') return json(res, 405, { error: 'Use GET or POST for Ask settings' });
      return json(res, 200, await settings());
    }
    if (url.pathname === '/api/ask/transcribe') return transcribeWith(voice && voiceKey, askFetch, req, res);
    if (url.pathname !== '/api/ask') return false;
    if (req.method === 'GET') {
      return json(res, 200, { enabled, voice, exchanges: await history(url.searchParams.get('problemId')) });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Use GET or POST for Ask' });
    if (!enabled) return json(res, 200, { enabled: false });
    const body = await readBody(req, { limit: 32768 });
    const { question, problemId = null, attemptId = null } = body;
    if (typeof question !== 'string' || !question.trim() || question.length > 8000) {
      throw new LearnerError(400, 'Question must be 1–8000 characters of text');
    }
    const validId = (id) => typeof id === 'string' && /^[\w-]+$/.test(id);
    if ((problemId !== null && !validId(problemId)) || (attemptId !== null && (!validId(attemptId) || !problemId))) {
      throw new LearnerError(400, 'Use a valid Problem and Attempt id');
    }
    let problem;
    let attempts = [];
    if (problemId !== null) {
      const { topics, problems } = await loadProgress(root);
      problem = problems.get(problemId);
      if (!problem) throw new LearnerError(404, 'No such Problem');
      assertProblemUnlocked(problem, topics);
      attempts = await listAttempts(join(root, 'data'), problemId);
    }
    if (attemptId !== null && !attempts.some((a) => a.id === attemptId)) {
      throw new LearnerError(404, 'No such Attempt on this Problem');
    }
    const openAttempt = attempts.find((a) => a.status === 'open');
    if (openAttempt && !openAttempt.firstIdea?.trim()) {
      throw new LearnerError(403, 'Write your First Idea first');
    }
    const attemptOpen = Boolean(openAttempt);
    const hintOnly = attemptOpen || (problem && solutionMissing(attempts).length > 0);
    const activeId = openAttempt?.id ?? attemptId;
    const system = 'You are a helpful learning tutor.'
      + (hintOnly ? ' Give hints and guiding questions only; never provide solutions or code.' : ' You may give full answers, solutions and code.')
      + (problem ? `\nProblem: ${problem.title}\n${problem.statement}` : '');
    const previous = (await history(problemId)).filter((e) => e.attemptId === activeId && e.attemptOpen === attemptOpen);
    const messages = [
      { role: 'system', content: system },
      ...previous.flatMap((e) => [{ role: 'user', content: e.question }, { role: 'assistant', content: e.answer }]),
      { role: 'user', content: question },
    ];
    const claude = provider === 'claude';
    const request = {
      sarvam: ['https://api.sarvam.ai/v2/chat/completions', { 'api-subscription-key': key },
        { model: 'sarvam-105b', messages, max_tokens: 1024 }],
      claude: ['https://api.anthropic.com/v1/messages', { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        { model: 'claude-sonnet-5-5', system, messages: messages.slice(1), max_tokens: 1024 }],
      nvidia: ['https://integrate.api.nvidia.com/v1/chat/completions', { Authorization: `Bearer ${key}` },
        // Reasoning model: its thinking tokens count toward max_tokens, so leave room for the answer.
        { model: 'thinkingmachines/inkling-2-mini', messages, max_tokens: 4096 }],
    }[provider];
    let answer;
    try {
      const response = await askFetch(request[0], {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...request[1] },
        body: JSON.stringify(request[2]),
        signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) throw new Error('Provider rejected request');
      const result = await response.json();
      answer = claude
        ? result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n')
        : result.choices[0].message.content;
      if (typeof answer !== 'string' || !answer.trim()) throw new Error('No answer');
    } catch {
      // Provider errors may contain credentials; never forward or log them.
      throw new LearnerError(502, 'Ask provider is unavailable. Please try again.');
    }
    const exchange = {
      timestamp: now().toISOString(), question, answer,
      attemptOpen, problemId, attemptId: activeId,
    };
    await writeJsonAtomic(join(logDir, `${randomUUID()}.json`), exchange);
    return json(res, 200, { enabled: true, exchange });
  };
}
