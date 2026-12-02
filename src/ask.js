import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { LearnerError, listAttempts, writeJsonAtomic } from './learner.js';
import { loadContent } from './content.js';

// Ignore inherited keys: Ask credentials come only from this root's .env.
function configuration(root) {
  const names = ['ASK_PROVIDER', 'SARVAM_API_KEY', 'ANTHROPIC_API_KEY'];
  const previous = names.map((name) => process.env[name]);
  try {
    for (const name of names) delete process.env[name];
    try {
      process.loadEnvFile(join(root, '.env'));
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    const provider = process.env.ASK_PROVIDER || 'sarvam';
    return { provider, key: process.env[provider === 'sarvam' ? 'SARVAM_API_KEY' : 'ANTHROPIC_API_KEY'] };
  } finally {
    names.forEach((name, i) => {
      if (previous[i] === undefined) delete process.env[name];
      else process.env[name] = previous[i];
    });
  }
}

// One atomic file per exchange avoids a shared log read-modify-write race.
export function createAsk(root, { now, askFetch = fetch }) {
  const { provider, key } = configuration(root);
  const enabled = Boolean(key && ['sarvam', 'claude'].includes(provider));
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
    if (url.pathname !== '/api/ask') return false;
    if (req.method === 'GET') {
      return json(res, 200, { enabled, exchanges: await history(url.searchParams.get('problemId')) });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Use GET or POST for Ask' });
    if (!enabled) return json(res, 200, { enabled: false });
    const body = await readBody(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new LearnerError(400, 'Send a JSON object');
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
      problem = (await loadContent(join(root, 'content'))).problems.get(problemId);
      if (!problem) throw new LearnerError(404, 'No such Problem');
      attempts = await listAttempts(join(root, 'data'), problemId);
    }
    if (attemptId !== null && !attempts.some((a) => a.id === attemptId)) {
      throw new LearnerError(404, 'No such Attempt on this Problem');
    }
    const openAttempt = attempts.find((a) => a.status === 'open');
    const attemptOpen = Boolean(openAttempt);
    const activeId = openAttempt?.id ?? attemptId;
    const system = 'You are a helpful learning tutor.'
      + (attemptOpen ? ' An Attempt is open: give hints and guiding questions only; never provide solutions or code.' : ' You may give full answers, solutions and code.')
      + (problem ? `\nProblem: ${problem.title}\n${problem.statement}` : '');
    const previous = (await history(problemId)).filter((e) => e.attemptId === activeId && e.attemptOpen === attemptOpen);
    const messages = [
      { role: 'system', content: system },
      ...previous.flatMap((e) => [{ role: 'user', content: e.question }, { role: 'assistant', content: e.answer }]),
      { role: 'user', content: question },
    ];
    const claude = provider === 'claude';
    let answer;
    try {
      const response = await askFetch(claude ? 'https://api.anthropic.com/v1/messages' : 'https://api.sarvam.ai/v2/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(claude
          ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' }
          : { 'api-subscription-key': key }) },
        body: JSON.stringify(claude
          ? { model: 'claude-sonnet-5-5', system, messages: messages.slice(1), max_tokens: 1024 }
          : { model: 'sarvam-105b', messages, max_tokens: 1024 }),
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

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 32768) throw new LearnerError(413, 'Ask request is too large');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new LearnerError(400, 'Body must be JSON');
  }
}

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}
