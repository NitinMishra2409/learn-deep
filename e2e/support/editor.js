// Helpers for driving the CodeMirror C++ editor with the keyboard (no setting of internals).
export const editorOf = (page) => page.getByRole('textbox', { name: 'C++ code' });

// Replaces the editor's whole text by typing: select all, delete, insert.
export async function setCode(page, code) {
  const editor = editorOf(page);
  await editor.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(code);
}

// The editor's text as the learner sees it, one line per .cm-line.
export const codeText = (page) => editorOf(page).evaluate((el) => [...el.querySelectorAll('.cm-line')].map((l) => l.textContent).join('\n'));
