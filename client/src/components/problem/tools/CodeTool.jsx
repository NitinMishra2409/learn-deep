import { lazy, Suspense, useRef, useState } from 'react';
import { Lightbulb, Play } from 'lucide-react';
import { Button, Kbd, Panel } from '../../../ui/index.jsx';
import { api } from '../../../lib/api.js';
import {
  getProblemContext, problemStore, requestFirstIdeaFocus, setTool, startAttempt, startWrongPathDraft, useProblemContext,
} from '../../../state/problemStore.js';
import { useStore } from '../../../lib/store.js';
import { capturable, diffLines, failingEvidence, isGood, summarize, verdictLabel } from '../../../lib/codeRun.js';
import { cx, fieldClass } from '../bits.jsx';
import { useWorkspace } from '../workspaceContext.js';

// The C++17 workbench for `code` Problems: a CodeMirror 6 editor, a "First Idea First" soft gate
// over the runner, authored-test / custom-input runs with verdict summaries and expandable diffs,
// and one-click "Capture as Wrong Path".
//
// State lives in the problem store so it survives tab and layout switches:
//   tool.code, tool.customInput, tool.result, tool.running, tool.bypassFor   (setTool)
//   startWrongPathDraft({ description, code, failingCase })                  Capture as Wrong Path
// The editor is code-split: CodeMirror loads only for `code` Problems.
const CodeEditor = lazy(() => import('./CodeEditor.jsx'));

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? '⌘' : 'Ctrl';

export default function CodeTool() {
  const { problemId, attempt, firstIdeaWritten } = useProblemContext();
  const tool = useStore(problemStore, (s) => s.tool);
  const { reveal } = useWorkspace();
  const [error, setError] = useState(null);
  const [startError, setStartError] = useState(null);
  const controls = useRef(null);

  const gated = !firstIdeaWritten && tool.bypassFor !== (attempt?.id ?? 'none');

  // Bring the learner to First Idea (starting the Attempt if needed): the soft gate's main action.
  const writeFirstIdea = async () => {
    setStartError(null);
    try {
      if (!getProblemContext().attempt) await startAttempt();
    } catch (err) {
      setStartError(`Could not start an Attempt: ${err.message}`);
      return;
    }
    reveal('attempt');
    requestFirstIdeaFocus();
  };

  const run = async (custom) => {
    if (problemStore.getState().tool.running) return;
    if (!getProblemContext().firstIdeaWritten && problemStore.getState().tool.bypassFor !== (getProblemContext().attempt?.id ?? 'none')) {
      writeFirstIdea(); // the keyboard shortcut meets the soft gate: go write the First Idea instead
      return;
    }
    const { code, customInput } = problemStore.getState().tool;
    const open = getProblemContext().attempt;
    setTool({ running: true, result: null });
    setError(null);
    try {
      const body = { code, ...(custom && { input: customInput }), ...(open && { attemptId: open.id }) };
      const result = await api.post(`/api/problems/${encodeURIComponent(problemId)}/run`, body);
      // The result remembers the exact source it ran, so evidence never follows later edits.
      setTool({ result: { ...result, code, custom: Boolean(custom) }, running: false });
    } catch (err) {
      setError(err.message);
      setTool({ running: false });
    }
  };

  // Evidence is copied from the run, never from the editor's later text.
  const capture = async (failing, description) => {
    setError(null);
    try {
      if (!getProblemContext().attempt) await startAttempt();
      const { result } = problemStore.getState().tool;
      startWrongPathDraft({ description, code: result.code, failingCase: failingEvidence(failing) });
    } catch (err) {
      setError(`Could not create Wrong Path: ${err.message}`);
    }
  };

  // Mod+Enter runs authored tests, Mod+Shift+Enter runs the custom input (also from the input box).
  const onInputKeyDown = (e) => {
    if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey)) return;
    e.preventDefault();
    run(e.shiftKey);
  };

  const escapeEditor = () => controls.current?.querySelector('button')?.focus();
  const stale = tool.result && tool.result.code !== tool.code;

  return (
    <div className="space-y-3">
      <div>
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
          <span className="font-medium">C++ editor <span className="font-normal text-fg-subtle">(clang++ -std=c++17 -O2)</span></span>
          <span className="text-xs text-fg-subtle"><Kbd>Tab</Kbd> indents 4 spaces · <Kbd>Esc</Kbd> leaves the editor</span>
        </div>
        <Suspense fallback={<div className="h-64 animate-pulse rounded-md border border-line bg-raised" role="status">Loading the editor…</div>}>
          <CodeEditor
            value={tool.code}
            onChange={(code) => setTool({ code })}
            onRun={() => run(false)}
            onRunCustom={() => run(true)}
            onEscape={escapeEditor}
          />
        </Suspense>
      </div>

      <div ref={controls}>
        {gated ? (
          <Panel tone="discovery" className="space-y-2 text-sm" data-gate="first-idea">
            <p className="flex items-center gap-1.5 font-medium text-discovery"><Lightbulb aria-hidden size={15} />First Idea First</p>
            <p className="text-fg-muted">
              Before you run anything, write your First Idea in the notebook, even a rough one. A guess you can compare against the runner is worth more than a green tick you did not predict.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" size="sm" onClick={writeFirstIdea}>Write my First Idea</Button>
              <Button size="sm" onClick={() => setTool({ bypassFor: attempt?.id ?? 'none' })}>Run without a First Idea</Button>
            </div>
            {startError && <p className="text-fail" role="alert">{startError}</p>}
          </Panel>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" disabled={tool.running} onClick={() => run(false)} aria-keyshortcuts={`${MOD}+Enter`}>
              <Play aria-hidden size={14} />Run test cases <Kbd>{MOD}+Enter</Kbd>
            </Button>
          </div>
        )}
      </div>

      <div>
        <label htmlFor="cpp-input" className="mb-1 block text-sm font-medium">Custom input</label>
        <textarea
          id="cpp-input"
          spellCheck={false}
          className={cx(fieldClass, 'min-h-20 resize-y font-mono text-[13px]')}
          value={tool.customInput}
          onChange={(e) => setTool({ customInput: e.target.value })}
          onKeyDown={onInputKeyDown}
        />
        {!gated && (
          <Button className="mt-2" disabled={tool.running} onClick={() => run(true)} aria-keyshortcuts={`${MOD}+Shift+Enter`}>
            Run on custom input <Kbd>{MOD}+Shift+Enter</Kbd>
          </Button>
        )}
      </div>

      <div aria-live="polite" className="space-y-2">
        {tool.running && <p className="text-sm text-fg-muted">Compiling and running…</p>}
        {error && <p className="text-sm text-fail" role="alert">{error}</p>}
        {tool.result && <RunResult result={tool.result} stale={stale} onCapture={capture} />}
      </div>
    </div>
  );
}

function RunResult({ result, stale, onCapture }) {
  const good = isGood(result.verdict);
  const custom = result.custom;
  return (
    <Panel tone={good ? 'mastered' : 'fail'} className="space-y-3 p-3 text-sm" aria-label="Run result">
      <div>
        <h3 className="text-base">{verdictLabel(result.verdict)}</h3>
        <p className="text-fg-muted">{summarize(result, { custom })}</p>
        {stale && <p className="mt-1 text-xs text-fg-subtle">The editor has changed since this run. Captured evidence uses the code that actually ran.</p>}
      </div>
      {result.verdict === 'compile-error' && (
        <div className="space-y-2">
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded bg-canvas/60 p-2 text-xs">{result.compileOutput}</pre>
          <Button size="sm" onClick={() => onCapture({ verdict: 'compile-error', compileOutput: result.compileOutput }, 'Failing run: compile-error')}>
            Capture as Wrong Path
          </Button>
        </div>
      )}
      <ul className="m-0 space-y-2 p-0" aria-label="Case results">
        {result.cases.map((c, i) => <CaseRow key={i} number={i + 1} c={c} custom={custom} onCapture={onCapture} />)}
      </ul>
    </Panel>
  );
}

function CaseRow({ number, c, custom, onCapture }) {
  const ok = isGood(c.verdict);
  const [open, setOpen] = useState(custom || (!ok && !c.hidden));
  const name = custom ? 'Custom input' : `${c.hidden ? 'Hidden case' : 'Case'} ${number}`;
  const canCapture = capturable(c);
  const capture = canCapture && (
    <Button
      size="sm"
      aria-label={`Capture as Wrong Path (${name})`}
      onClick={() => onCapture(c, `Failing run: ${c.verdict}`)}
    >
      Capture as Wrong Path
    </Button>
  );

  if (c.hidden) {
    return (
      <li className="list-none rounded border border-line bg-surface p-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={ok ? 'text-mastered' : 'text-fail'}>{name}: {verdictLabel(c.verdict)}</span>
          {capture}
        </div>
        <p className="mt-1 text-xs text-fg-muted">Hidden case: its input and expected output are not shown.</p>
      </li>
    );
  }

  return (
    <li className="list-none rounded border border-line bg-surface p-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={open}
          className={cx('cursor-pointer text-left', ok ? 'text-mastered' : 'text-fail')}
          onClick={() => setOpen((o) => !o)}
        >
          <span aria-hidden className="mr-1 inline-block w-3 text-fg-subtle">{open ? '▾' : '▸'}</span>
          {name}: {verdictLabel(c.verdict)}
        </button>
        {capture}
      </div>
      {open && (
        <div className="mt-2 space-y-1.5">
          <Field label="Input" text={c.input} />
          {c.verdict === 'wrong' && c.expected !== null ? <Diff expected={c.expected} actual={c.actual} /> : (
            <>
              {c.expected !== null && <Field label="Expected" text={c.expected} />}
              <Field label={custom ? 'Output' : 'Your output'} text={c.actual} />
            </>
          )}
          {c.error && <Field label="Error" text={c.error} />}
        </div>
      )}
    </li>
  );
}

// Expected vs your output, line by line; differing lines are marked (and read out as such).
function Diff({ expected, actual }) {
  const rows = diffLines(expected, actual);
  return (
    <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Expected and your output">
      {[['expected', 'Expected'], ['actual', 'Your output']].map(([key, label]) => (
        <div key={key} className="min-w-0">
          <p className="text-xs text-fg-subtle">{label}</p>
          <pre className="max-h-48 overflow-auto rounded bg-canvas/60 p-2 text-xs">
            {rows.length === 0 && <span className="text-fg-subtle">(empty)</span>}
            {rows.map((row, i) => (
              <span key={i} className={cx('block whitespace-pre-wrap break-words', !row.same && 'bg-fail/20')}>
                {row[key] === null ? '' : row[key] || ' '}
                {!row.same && <span className="sr-only"> (differs)</span>}
              </span>
            ))}
          </pre>
        </div>
      ))}
    </div>
  );
}

const Field = ({ label, text }) => (
  <div>
    <p className="text-xs text-fg-subtle">{label}</p>
    <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded bg-canvas/60 p-2 text-xs">{text === '' ? '(empty)' : text}</pre>
  </div>
);
