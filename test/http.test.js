import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { LearnerError } from '../src/learner.js';
import { readBody } from '../src/http.js';

test('readBody accepts object JSON across byte chunks and rejects other JSON values', async () => {
  const bytes = Buffer.from('{"text":"λ"}');
  assert.deepEqual(await readBody(Readable.from([...bytes].map((byte) => Buffer.from([byte])))), { text: 'λ' });
  for (const text of ['', '{', 'null', '[]', '1', 'true', '"text"']) {
    await assert.rejects(readBody(Readable.from([Buffer.from(text)])),
      (err) => err instanceof LearnerError && err.status === 400, text);
  }
});

test('readBody counts bytes across chunks and enforces the requested limit', async () => {
  assert.deepEqual(await readBody(Readable.from([Buffer.from('{}')]), { limit: 2 }), {});
  await assert.rejects(readBody(Readable.from([Buffer.from('{'), Buffer.from(' }')]), { limit: 2 }),
    (err) => err instanceof LearnerError && err.status === 413);
  await assert.rejects(readBody(Readable.from([Buffer.from('{"x":"λ"}')]), { limit: 9 }),
    (err) => err instanceof LearnerError && err.status === 413);
});
