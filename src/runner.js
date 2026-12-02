import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadContent } from './content.js';
import { LearnerError, updateJson } from './learner.js';

// POST /api/problems/<id>/run with { code, input?, attemptId? }. Returns false
// when the request is not ours. Without `input` the code runs against the
// Problem's `tests` ([{ input, expected, hidden? }]); with it, once on that input.
// Hidden cases come back as { verdict, hidden: true } only. With `attemptId`
// the run is appended to that Attempt's `runs`:
// { at, code, input (null unless custom), verdict, compileOutput, cases }.
export async function handleRun(req, res, root) {
  const m = req.method === 'POST' && req.url.match(/^\/api\/problems\/([\w-]+)\/run$/);
  if (!m) return false;
  const problem = (await loadContent(join(root, 'content'))).problems.get(m[1]);
  if (!problem) throw new LearnerError(404, `No Problem "${m[1]}"`);
  const { code, input, attemptId } = await readBody(req);
  if (typeof code !== 'string') throw new LearnerError(400, '"code" must be text');
  if (input !== undefined && typeof input !== 'string') throw new LearnerError(400, '"input" must be text');
  if (attemptId !== undefined && !/^[\w-]+$/.test(attemptId)) throw new LearnerError(404, 'No such Attempt');

  const tests = input === undefined ? problem.tests ?? [] : [{ input }];
  const result = await runCpp(code, tests);
  result.cases = result.cases.map((c, i) => (tests[i].hidden ? { verdict: c.verdict, hidden: true } : c));

  if (attemptId !== undefined) {
    const file = join(root, 'data', 'attempts', problem.id, `${attemptId}.json`);
    const entry = { at: new Date().toISOString(), code, input: input ?? null, ...result };
    try {
      await updateJson(file, (attempt) => ({ ...attempt, runs: [...(attempt.runs ?? []), entry] }));
    } catch (err) {
      if (err.code === 'ENOENT') throw new LearnerError(404, `No Attempt "${attemptId}" on this Problem`);
      throw err;
    }
  }
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(result));
}

async function readBody(req) {
  let text = '';
  for await (const chunk of req) text += chunk;
  try {
    const body = JSON.parse(text);
    if (body && typeof body === 'object') return body;
  } catch {}
  throw new LearnerError(400, 'Body must be a JSON object');
}

// C++ runner: compiles `code` with the system clang++ into a temp dir and runs
// it once per test case. `cases` is a list of { input, expected? }.
// Returns { verdict, compileOutput, cases: [{ verdict, input, expected, actual, error }] }.
// Case verdicts: pass | wrong | runtime-error | timeout, or `ran` for a case
// with no `expected` (custom input). On a compile error the run's verdict is
// `compile-error`, `compileOutput` holds the compiler's message and `cases` is
// empty. The run's verdict is its first non-pass case verdict, else `pass`.
export async function runCpp(code, cases, { timeLimitMs = 2000, outputLimit = 64 * 1024 } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'learn-deep-run-'));
  try {
    await writeFile(join(dir, 'main.cpp'), code);
    const compiled = await exec('clang++', ['-std=c++17', '-O2', '-o', 'main', 'main.cpp'], { cwd: dir, timeLimitMs: 60000, outputLimit });
    if (compiled.code !== 0 || compiled.timedOut) {
      return { verdict: 'compile-error', compileOutput: compiled.stderr || compiled.stdout, cases: [] };
    }
    const results = [];
    for (const c of cases) {
      const ran = await exec(join(dir, 'main'), [], { cwd: dir, input: c.input ?? '', timeLimitMs, outputLimit });
      results.push({ verdict: verdictOf(ran, c.expected), input: c.input ?? '', expected: c.expected ?? null, actual: ran.stdout, error: errorOf(ran) });
    }
    const failed = results.find((r) => r.verdict !== 'pass');
    return { verdict: failed ? failed.verdict : 'pass', compileOutput: compiled.stderr, cases: results };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function verdictOf(ran, expected) {
  if (ran.timedOut) return 'timeout';
  if (ran.code !== 0 || ran.overflow) return 'runtime-error';
  if (expected === undefined || expected === null) return 'ran';
  return normalize(ran.stdout) === normalize(expected) ? 'pass' : 'wrong';
}

function errorOf(ran) {
  if (ran.timedOut) return 'Too slow: stopped after the time limit';
  if (ran.overflow) return 'Too much output: stopped at the output limit';
  if (ran.signal) return `Crashed (${ran.signal})\n${ran.stderr}`.trim();
  if (ran.code !== 0) return `Exited with code ${ran.code}\n${ran.stderr}`.trim();
  return ran.stderr;
}

// Trailing spaces on a line and trailing blank lines don't count.
const normalize = (text) => text.replace(/[ \t\r]+$/gm, '').replace(/\n+$/, '');

// Runs one process; kills it on the time limit or once stdout passes `outputLimit` bytes.
function exec(cmd, args, { cwd, input = '', timeLimitMs, outputLimit }) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd });
    const out = { stdout: '', stderr: '', timedOut: false, overflow: false };
    const timer = setTimeout(() => { out.timedOut = true; child.kill('SIGKILL'); }, timeLimitMs);
    const collect = (name) => (chunk) => {
      out[name] += chunk;
      if (out[name].length > outputLimit) {
        out[name] = out[name].slice(0, outputLimit);
        out.overflow = name === 'stdout';
        child.kill('SIGKILL');
      }
    };
    child.stdout.setEncoding('utf8').on('data', collect('stdout'));
    child.stderr.setEncoding('utf8').on('data', collect('stderr'));
    child.stdin.on('error', () => {}); // the program may exit without reading its input
    child.stdin.end(input);
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      resolve({ ...out, code, signal: out.timedOut || out.overflow ? null : signal });
    });
  });
}
