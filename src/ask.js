import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { LearnerError, listAttempts, writeJsonAtomic } from './learner.js';
import { assertProblemUnlocked, loadProgress } from './progress.js';
import { solutionMissing } from './solution.js';
import { json, readBody, readRaw } from './http.js';
import { ANIMATION_MODEL, ANIMATION_PROMPT, checkStepScript, cleanStepScript, knownBlock, parseStepScript } from './animation.js';

// Ignore inherited keys: Ask credentials come only from this root's .env.
function configuration(root) {
  const keyNames = { sarvam: 'SARVAM_API_KEY', claude: 'ANTHROPIC_API_KEY', nvidia: 'NVIDIA_API_KEY' };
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
    return {
      provider, key: keyNames[provider] && process.env[keyNames[provider]],
      voiceKey: process.env.DEEPGRAM_API_KEY, animateKey: process.env.NVIDIA_API_KEY,
    };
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

const validId = (id) => typeof id === 'string' && /^[\w-]+$/.test(id);

// The guards Ask and Animations share: the Problem's Topic is unlocked and an open
// Attempt has its First Idea. Hint-only while an Attempt is open or the Solution is locked.
async function problemContext(root, problemId) {
  if (problemId === null) return { attempts: [], hintOnly: false };
  const { topics, problems, tracks } = await loadProgress(root);
  const problem = problems.get(problemId);
  if (!problem) throw new LearnerError(404, 'No such Problem');
  assertProblemUnlocked(problem, topics);
  const attempts = await listAttempts(join(root, 'data'), problemId);
  const openAttempt = attempts.find((a) => a.status === 'open');
  if (openAttempt && !openAttempt.firstIdea?.trim()) {
    throw new LearnerError(403, 'Write your First Idea first');
  }
  const topic = tracks.flatMap((t) => t.topics).find((t) => t.id === problem.topic);
  return { problem, topic, attempts, openAttempt, hintOnly: Boolean(openAttempt) || solutionMissing(attempts).length > 0 };
}

const CANT_ANIMATE = "Can't animate this yet.";

// An Animation: one NVIDIA model whatever ASK_PROVIDER is; a broken step script gets one retry.
async function animateWith(root, animateKey, askFetch, req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Use POST to animate' });
  if (!animateKey) return json(res, 200, { enabled: false });
  const { request, problemId = null } = await readBody(req, { limit: 8192 });
  if (typeof request !== 'string' || !request.trim() || request.length > 2000) {
    throw new LearnerError(400, 'Say what to animate in 1–2000 characters');
  }
  if (problemId !== null && !validId(problemId)) throw new LearnerError(400, 'Use a valid Problem id');
  const { problem, topic, hintOnly } = await problemContext(root, problemId);
  const system = ANIMATION_PROMPT + (!problem ? ''
    : hintOnly ? `\n\nThe learner is working on a Problem in the Topic "${topic.title}" and has not solved it yet. Animate the Topic's idea on a generic example of your own; never use the Problem's input.`
      : `\n\nThe learner has solved this Problem, so you may use the Problem's own input.\nProblem: ${problem.title}\n${problem.statement}`);
  const messages = [{ role: 'system', content: system }, { role: 'user', content: request }];
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let text;
    try {
      text = await callProvider(askFetch, 'nvidia', animateKey, messages, { body: { model: ANIMATION_MODEL }, timeout: 60000 });
    } catch {
      // Provider errors may contain credentials; never forward or log them.
      throw new LearnerError(502, 'Animations are unavailable. Please try again.');
    }
    const script = parseStepScript(text);
    if (typeof script?.block === 'string' && !knownBlock(script.block)) break;
    const problem = checkStepScript(script);
    if (!problem) return json(res, 200, { enabled: true, animation: cleanStepScript(script) });
    messages.push({ role: 'assistant', content: text }, { role: 'user', content: `That step script is broken: ${problem} Reply with the corrected JSON only.` });
  }
  return json(res, 200, { enabled: true, animation: null, message: CANT_ANIMATE });
}

// One chat call to a provider. messages[0] is the system prompt. Throws on any failure;
// callers must hide the error, since provider errors may contain credentials.
export async function callProvider(askFetch, provider, key, messages, options = {}) {
  const system = messages[0].content;
  const request = {
    sarvam: ['https://api.sarvam.ai/v2/chat/completions', { 'api-subscription-key': key },
      { model: 'sarvam-105b', messages, max_tokens: 1024 }],
    claude: ['https://api.anthropic.com/v1/messages', { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      { model: 'claude-sonnet-5-5', system, messages: messages.slice(1), max_tokens: 1024 }],
    nvidia: ['https://integrate.api.nvidia.com/v1/chat/completions', { Authorization: `Bearer ${key}` },
      // Reasoning model: its thinking tokens count toward max_tokens, so leave room for the answer.
      { model: 'thinkingmachines/inkling-2-mini', messages, max_tokens: 4096 }],
  }[provider];
  const response = await askFetch(request[0], {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...request[1] },
    body: JSON.stringify({ ...request[2], ...options.body }),
    signal: AbortSignal.timeout(options.timeout ?? 30000),
  });
  if (!response.ok) throw new Error('Provider rejected request');
  const result = await response.json();
  const answer = provider === 'claude'
    ? result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n')
    : result.choices[0].message.content;
  if (typeof answer !== 'string' || !answer.trim()) throw new Error('No answer');
  return answer;
}

// One atomic file per exchange avoids a shared log read-modify-write race.
export function createAsk(root, { now, askFetch = fetch }) {
  const { provider, key, voiceKey, animateKey } = configuration(root);
  const enabled = Boolean(key);
  const voice = Boolean(enabled && voiceKey);
  const logDir = join(root, 'data', 'ask');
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
    if (url.pathname === '/api/ask/transcribe') return transcribeWith(voice && voiceKey, askFetch, req, res);
    if (url.pathname === '/api/ask/animate') return animateWith(root, animateKey, askFetch, req, res);
    if (url.pathname !== '/api/ask') return false;
    if (req.method === 'GET') {
      return json(res, 200, { enabled, voice, animate: Boolean(animateKey), exchanges: await history(url.searchParams.get('problemId')) });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Use GET or POST for Ask' });
    if (!enabled) return json(res, 200, { enabled: false });
    const body = await readBody(req, { limit: 32768 });
    const { question, problemId = null, attemptId = null } = body;
    if (typeof question !== 'string' || !question.trim() || question.length > 8000) {
      throw new LearnerError(400, 'Question must be 1–8000 characters of text');
    }
    if ((problemId !== null && !validId(problemId)) || (attemptId !== null && (!validId(attemptId) || !problemId))) {
      throw new LearnerError(400, 'Use a valid Problem and Attempt id');
    }
    const { problem, attempts, openAttempt, hintOnly } = await problemContext(root, problemId);
    if (attemptId !== null && !attempts.some((a) => a.id === attemptId)) {
      throw new LearnerError(404, 'No such Attempt on this Problem');
    }
    const attemptOpen = Boolean(openAttempt);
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
    let answer;
    try {
      answer = await callProvider(askFetch, provider, key, messages);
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
