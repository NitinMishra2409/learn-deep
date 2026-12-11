import { useState } from 'react';
import { Button, Panel } from '../../../ui/index.jsx';
import { api } from '../../../lib/api.js';
import { problemStore, setTool, startAttempt, startWrongPathDraft, useProblemContext } from '../../../state/problemStore.js';
import { useStore } from '../../../lib/store.js';
import { cx, fieldClass } from '../bits.jsx';

// C++ runner (code Problems). PLACEHOLDER-GRADE: a plain textarea with the legacy page's
// features (run authored tests, run custom input, per-case results, Capture as Wrong Path).
// Ticket #39 replaces this component with the CodeMirror 6 workbench; keep reading/writing
// the same store state so nothing else changes:
//   tool.code, tool.customInput, tool.result, tool.running    (state/problemStore.js, setTool)
//   startWrongPathDraft({ description, code, failingCase })   Capture as Wrong Path
const VERDICTS = { pass: 'Pass', wrong: 'Wrong answer', 'compile-error': 'Compile error', 'runtime-error': 'Runtime error', timeout: 'Too slow (timeout)', ran: 'Ran' };
const GOOD = ['pass', 'ran'];

export default function CodeTool() {
  const { problemId, attempt } = useProblemContext();
  const tool = useStore(problemStore, (s) => s.tool);
  const [error, setError] = useState(null);

  const run = async (custom) => {
    setTool({ running: true, result: null });
    setError(null);
    try {
      const body = { code: tool.code, ...(custom && { input: tool.customInput }), ...(attempt && { attemptId: attempt.id }) };
      const result = await api.post(`/api/problems/${encodeURIComponent(problemId)}/run`, body);
      setTool({ result: { ...result, code: tool.code }, running: false });
    } catch (err) {
      setError(err.message);
      setTool({ running: false });
    }
  };

  // Evidence is copied from the run, never from the editor's later text.
  const capture = async (failingCase) => {
    setError(null);
    try {
      if (!attempt) await startAttempt();
      const evidence = failingCase.hidden ? { verdict: failingCase.verdict, hidden: true } : { ...failingCase };
      startWrongPathDraft({ description: `Failing run: ${evidence.verdict}`, code: tool.result.code, failingCase: evidence });
    } catch (err) {
      setError(`Could not create Wrong Path: ${err.message}`);
    }
  };

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor="cpp-code" className="mb-1 block text-sm font-medium">C++ code <span className="font-normal text-fg-subtle">(clang++ -std=c++17 -O2)</span></label>
        <textarea
          id="cpp-code"
          spellCheck={false}
          className={cx(fieldClass, 'min-h-64 resize-y font-mono text-[13px] leading-relaxed')}
          value={tool.code}
          onChange={(e) => setTool({ code: e.target.value })}
          onKeyDown={(e) => {
            if (e.key !== 'Tab' || e.shiftKey) return;
            e.preventDefault();
            const { selectionStart: a, selectionEnd: b, value } = e.target;
            setTool({ code: `${value.slice(0, a)}    ${value.slice(b)}` });
            requestAnimationFrame(() => e.target.setSelectionRange(a + 4, a + 4));
          }}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={tool.running} onClick={() => run(false)}>Run test cases</Button>
      </div>
      <div>
        <label htmlFor="cpp-input" className="mb-1 block text-sm font-medium">Custom input</label>
        <textarea id="cpp-input" spellCheck={false} className={cx(fieldClass, 'min-h-20 resize-y font-mono text-[13px]')} value={tool.customInput} onChange={(e) => setTool({ customInput: e.target.value })} />
        <Button className="mt-2" disabled={tool.running} onClick={() => run(true)}>Run on custom input</Button>
      </div>
      <div aria-live="polite" className="space-y-2">
        {tool.running && <p className="text-sm text-fg-muted">Compiling and running…</p>}
        {error && <p className="text-sm text-fail" role="alert">{error}</p>}
        {tool.result && <RunResult result={tool.result} onCapture={capture} />}
      </div>
    </div>
  );
}

function RunResult({ result, onCapture }) {
  const good = GOOD.includes(result.verdict);
  return (
    <Panel tone={good ? 'mastered' : 'fail'} className="space-y-2 p-3 text-sm" aria-label="Run result">
      <h3 className="text-base">{VERDICTS[result.verdict] ?? result.verdict}</h3>
      {result.verdict === 'compile-error' && (
        <>
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded bg-canvas/60 p-2 text-xs">{result.compileOutput}</pre>
          <Button size="sm" onClick={() => onCapture({ verdict: 'compile-error', compileOutput: result.compileOutput })}>Capture as Wrong Path</Button>
        </>
      )}
      {result.cases.map((c, i) => {
        const ok = GOOD.includes(c.verdict);
        return (
          <details key={i} open={!ok && !c.hidden} className="rounded border border-line bg-surface p-2">
            <summary className={cx('cursor-pointer', ok ? 'text-mastered' : 'text-fail')}>
              Case {i + 1}{c.hidden ? ' (hidden)' : ''}: {VERDICTS[c.verdict] ?? c.verdict}
            </summary>
            <div className="mt-2 space-y-1.5">
              {!ok && ['wrong', 'runtime-error', 'timeout'].includes(c.verdict) && <Button size="sm" onClick={() => onCapture(c)}>Capture as Wrong Path</Button>}
              {c.hidden ? <p className="text-fg-muted">Hidden case: its input is not shown.</p> : (
                <>
                  <Field label="Input" text={c.input} />
                  {c.expected !== null && <Field label="Expected" text={c.expected} />}
                  <Field label="Your output" text={c.actual} />
                  {c.error && <Field label="Error" text={c.error} />}
                </>
              )}
            </div>
          </details>
        );
      })}
    </Panel>
  );
}

const Field = ({ label, text }) => (
  <div>
    <p className="text-xs text-fg-subtle">{label}</p>
    <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded bg-canvas/60 p-2 text-xs">{text}</pre>
  </div>
);
