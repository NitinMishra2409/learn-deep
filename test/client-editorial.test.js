import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseEditorial, parseInline } from '../client/src/lib/editorial.js';

const types = (blocks) => blocks.map((b) => b.type);

test('headings, Input/Output examples, Checkpoint callouts and prose', () => {
  const blocks = parseEditorial([
    'Print a triangle.', '', 'Input: one integer n.', 'Output: n rows.', '',
    'Example', 'Input:', '3', 'Output:', '*', '**', '***', '',
    'Checkpoint: predict n=2.', 'Then trace it.', '', 'Use arithmetic loops, not strings.',
  ].join('\n'));
  assert.deepEqual(types(blocks), ['paragraph', 'paragraph', 'heading', 'example', 'callout', 'paragraph']);
  assert.equal(blocks[0].text, 'Print a triangle.');
  assert.deepEqual(blocks[2], { type: 'heading', text: 'Example' });
  assert.deepEqual(blocks[3], { type: 'example', input: '3', output: '*\n**\n***' });
  assert.deepEqual(blocks[4], { type: 'callout', tone: 'checkpoint', label: 'Checkpoint', text: 'predict n=2.\nThen trace it.' });
});

test('"Input: text" with content after the colon is prose, not an example', () => {
  const blocks = parseEditorial('Input: one integer n, 0 <= n <= 9.\nOutput: YES or NO.');
  assert.deepEqual(types(blocks), ['paragraph']);
});

test('numbered steps keep their numbers; following unindented lines are not swallowed', () => {
  const blocks = parseEditorial('Tasks\n1. First task\n2. Second task\n   continued here\nWrong Path: rounding it.');
  assert.deepEqual(types(blocks), ['heading', 'steps', 'callout']);
  assert.deepEqual(blocks[1], { type: 'steps', start: 1, items: ['First task', 'Second task continued here'] });
  assert.equal(blocks[2].tone, 'wrong-path');
});

test('shell commands become code blocks but prose starting with a command word does not', () => {
  const blocks = parseEditorial([
    'Run these:', 'git add profile.txt', 'git commit -m "Save"', '',
    'git status --short should be empty.',
  ].join('\n'));
  assert.deepEqual(types(blocks), ['paragraph', 'code', 'paragraph']);
  assert.deepEqual(blocks[1], { type: 'code', text: 'git add profile.txt\ngit commit -m "Save"', language: 'sh' });
});

test('a C++ solution is one code block, comments and all', () => {
  const src = '#include <iostream>\nint main() {}\n\n// Alternative Solution: other loop';
  assert.deepEqual(parseEditorial(src), [{ type: 'code', text: src, language: 'cpp' }]);
});

test('file listings get a filename caption and keep their HTML as text', () => {
  const blocks = parseEditorial('Save these.\n\nindex.html\n<!doctype html>\n<p>Hi</p>\n\nstyles.css\na {\n  color: red;\n}');
  assert.deepEqual(types(blocks), ['paragraph', 'code', 'code']);
  assert.equal(blocks[1].filename, 'index.html');
  assert.equal(blocks[1].text, '<!doctype html>\n<p>Hi</p>');
  assert.equal(blocks[2].filename, 'styles.css');
});

test('HTML in content stays literal text: no block or inline token carries markup semantics', () => {
  const evil = '<script>alert(1)</script>\n<img src=x onerror=alert(1)>';
  const blocks = parseEditorial(`Heads up\n${evil}`);
  assert.equal(JSON.stringify(blocks).includes('<script>alert(1)</script>'), true); // preserved as data
  for (const b of blocks) assert.ok(['heading', 'paragraph', 'code'].includes(b.type));
  assert.deepEqual(parseInline('Use <p>text</p> and `x < y`'), [
    { type: 'text', text: 'Use ' }, { type: 'code', text: '<p>' }, { type: 'text', text: 'text' },
    { type: 'code', text: '</p>' }, { type: 'text', text: ' and ' }, { type: 'code', text: 'x < y' },
  ]);
});

test('every real Problem statement and solution parses without throwing and keeps all its text', () => {
  const root = new URL('../content', import.meta.url).pathname;
  let checked = 0;
  for (const track of readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    for (const topic of readdirSync(join(root, track.name), { withFileTypes: true }).filter((d) => d.isDirectory())) {
      let files = [];
      try { files = readdirSync(join(root, track.name, topic.name, 'problems')); } catch { continue; }
      for (const file of files) {
        const p = JSON.parse(readFileSync(join(root, track.name, topic.name, 'problems', file), 'utf8'));
        for (const text of [p.statement, p.solution].filter(Boolean)) {
          const blocks = parseEditorial(text);
          const words = JSON.stringify(blocks).match(/[A-Za-z]{4,}/g) ?? [];
          const original = text.match(/[A-Za-z]{4,}/g) ?? [];
          assert.ok(words.length >= original.length * 0.95, `${file} lost text`);
          checked++;
        }
      }
    }
  }
  assert.ok(checked > 10);
});

test('empty input gives no blocks', () => {
  assert.deepEqual(parseEditorial(''), []);
  assert.deepEqual(parseEditorial(undefined), []);
});
