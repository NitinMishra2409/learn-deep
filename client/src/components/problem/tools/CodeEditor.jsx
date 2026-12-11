import { useEffect, useRef } from 'react';
import { Compartment, EditorState, Prec } from '@codemirror/state';
import { EditorView, drawSelection, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentLess, indentMore } from '@codemirror/commands';
import { HighlightStyle, bracketMatching, indentOnInput, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { cpp } from '@codemirror/lang-cpp';
import { tags as t } from '@lezer/highlight';
import { themeStore } from '../../../lib/theme.js';
import { useStore } from '../../../lib/store.js';

// CodeMirror 6 C++17 editor. Colours come from the app's semantic CSS variables
// (styles/index.css), so Warm Obsidian / Warm Paper switch with <html data-theme> without
// rebuilding the editor; the `dark` facet is still reconfigured so built-in widgets follow.
//
// Props: value, onChange(text), onRun(), onRunCustom(), onEscape().
// Keys: Tab / Shift+Tab indent by 4 spaces, Escape hands focus back to the page (so Tab never
// traps keyboard users), Mod+Enter / Mod+Shift+Enter run (Ctrl or Cmd, both accepted).

const editorTheme = EditorView.theme({
  '&': { color: 'var(--fg)', backgroundColor: 'var(--raised)', fontSize: '13px', borderRadius: '6px', border: '1px solid var(--line-strong)' },
  '&.cm-focused': { outline: '2px solid var(--accent)', outlineOffset: '1px' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.6', minHeight: '16rem', maxHeight: '34rem', overflow: 'auto' },
  '.cm-content': { caretColor: 'var(--accent)', padding: '8px 0' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--accent)' },
  '.cm-gutters': { backgroundColor: 'var(--surface)', color: 'var(--fg-subtle)', border: 'none', borderRight: '1px solid var(--line)' },
  '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--accent) 7%, transparent)' },
  '.cm-activeLineGutter': { backgroundColor: 'color-mix(in srgb, var(--accent) 12%, transparent)', color: 'var(--fg-muted)' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection': {
    backgroundColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
  },
  '.cm-matchingBracket, &.cm-focused .cm-matchingBracket': { backgroundColor: 'color-mix(in srgb, var(--accent) 28%, transparent)', outline: '1px solid var(--accent)' },
  '.cm-nonmatchingBracket': { backgroundColor: 'var(--fail-soft)', outline: '1px solid var(--fail)' },
});

const highlight = HighlightStyle.define([
  { tag: [t.keyword, t.modifier, t.controlKeyword, t.operatorKeyword], color: 'var(--accent)' },
  { tag: [t.string, t.special(t.string), t.character], color: 'var(--mastered)' },
  { tag: [t.number, t.bool, t.null], color: 'var(--gap)' },
  { tag: [t.comment, t.lineComment, t.blockComment], color: 'var(--fg-subtle)', fontStyle: 'italic' },
  { tag: [t.typeName, t.className, t.namespace], color: 'var(--discovery)' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: 'var(--fg)', fontWeight: '600' },
  { tag: [t.processingInstruction, t.meta, t.macroName], color: 'var(--fg-muted)' },
  { tag: [t.operator, t.punctuation, t.bracket], color: 'var(--fg-muted)' },
]);

const INDENT = '    ';

// Tab: with a caret insert four spaces; with a selection indent every selected line.
function indentOrInsert(view) {
  const { state } = view;
  if (state.selection.ranges.some((r) => !r.empty)) return indentMore(view);
  view.dispatch(state.update(state.replaceSelection(INDENT), { scrollIntoView: true, userEvent: 'input' }));
  return true;
}

export default function CodeEditor({ value, onChange, onRun, onRunCustom, onEscape }) {
  const host = useRef(null);
  const view = useRef(null);
  const callbacks = useRef({});
  callbacks.current = { onChange, onRun, onRunCustom, onEscape };
  const theme = useStore(themeStore, (s) => s.theme);
  const themeSlot = useRef(new Compartment());

  useEffect(() => {
    const run = (name) => () => { callbacks.current[name]?.(); return true; };
    const state = EditorState.create({
      doc: value,
      extensions: [
        Prec.highest(keymap.of([
          { key: 'Mod-Shift-Enter', run: run('onRunCustom'), preventDefault: true },
          { key: 'Ctrl-Shift-Enter', run: run('onRunCustom'), preventDefault: true },
          { key: 'Meta-Shift-Enter', run: run('onRunCustom'), preventDefault: true },
          { key: 'Mod-Enter', run: run('onRun'), preventDefault: true },
          { key: 'Ctrl-Enter', run: run('onRun'), preventDefault: true },
          { key: 'Meta-Enter', run: run('onRun'), preventDefault: true },
          { key: 'Escape', run: run('onEscape') },
          { key: 'Tab', run: indentOrInsert, shift: indentLess },
        ])),
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        drawSelection(),
        indentUnit.of(INDENT),
        EditorState.tabSize.of(4),
        indentOnInput(),
        bracketMatching(),
        syntaxHighlighting(highlight),
        cpp(),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        editorTheme,
        themeSlot.current.of(EditorView.theme({}, { dark: themeStore.getState().theme === 'dark' })),
        EditorView.contentAttributes.of({ 'aria-label': 'C++ code', 'aria-multiline': 'true', spellcheck: 'false', autocorrect: 'off', autocapitalize: 'off' }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) callbacks.current.onChange?.(update.state.doc.toString());
        }),
      ],
    });
    view.current = new EditorView({ state, parent: host.current });
    return () => { view.current?.destroy(); view.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Text changed from outside the editor (restore, template): replace without echoing back.
  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== value) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
  }, [value]);

  useEffect(() => {
    view.current?.dispatch({ effects: themeSlot.current.reconfigure(EditorView.theme({}, { dark: theme === 'dark' })) });
  }, [theme]);

  return <div ref={host} className="min-w-0" />;
}
