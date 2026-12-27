import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt } from '../web/lib/prompts.js';
import { validateResponse } from '../web/lib/response.js';
import { makeRecord, mergeRecords, encrypt, decrypt } from '../web/lib/memory.js';
import { redact } from '../web/lib/common.js';

const fact = (i, text = 'x'.repeat(200)) => ({ id: 'F' + i, area: 'database', text, confidence: 'verified', source: { path: 'manifest.json', branch: 'av-db' } });
const knowledge = { main_sha: 'a'.repeat(40), db_sha: 'b'.repeat(40), db_version: 1, facts: Array.from({ length: 30 }, (_, i) => fact(i)) };
const files = { 'a.kt': 10 };
const answer = o => '```json\n' + JSON.stringify({ task_id: 't1', summary: 's', claims: [], proposals: [], ...o }) + '\n```';

test('context is split within the budget', () => {
  const p = buildPrompt(knowledge, 'db-review', { budget: 2500 });
  assert.ok(p.parts.length > 1);
  assert.ok(p.parts.every(x => x.length <= 2500));
});
test('secrets are removed from outgoing text', () => {
  const p = buildPrompt({ ...knowledge, facts: [fact(1, 'token ghp_' + 'A'.repeat(36))] }, 'db-review');
  assert.ok(!p.parts.join().includes('ghp_AAAA'));
  assert.equal(redact('task_id: task-db-review-8c453ff-my54k351abc').hits, 0);
  assert.equal(redact('-----BEGIN PRIVATE KEY-----\nabc').hits, 1);
});
test('valid answer with a real source', () => {
  const r = validateResponse(answer({ claims: [{ text: 'c', sources: [{ path: 'a.kt', line: 3 }] }] }), { taskId: 't1', files });
  assert.equal(r.ok, true); assert.equal(r.risk, 'low');
});
test('invented sources, wrong task, truncation and certainty claims are caught', () => {
  const v = o => validateResponse(answer(o), { taskId: 't1', files });
  assert.equal(v({ claims: [{ text: 'c', sources: [{ path: 'no.kt' }] }] }).checked_claims[0].status, 'unknown-path');
  assert.equal(v({ claims: [{ text: 'c', sources: [{ path: 'a.kt', line: 99 }] }] }).checked_claims[0].status, 'bad-line');
  assert.equal(v({ task_id: 'other' }).ok, false);
  assert.equal(validateResponse('```json\n{"task_id":"t1",', { taskId: 't1', files }).ok, false);
  assert.equal(validateResponse('', { taskId: 't1', files }).ok, false);
  assert.ok(v({ summary: 'امضای دیتابیس معتبر است' }).warnings.length);
  assert.equal(v({ proposals: [{ files: ['av-db/custom.json'] }] }).ok, false);
});
test('memory deduplicates and encrypted export round-trips', async () => {
  const a = await makeRecord({ kind: 'decision', source: 'user', data: { b: 1, a: 2 } });
  const b = await makeRecord({ kind: 'decision', source: 'user', data: { a: 2, b: 1 } });
  assert.equal(a.id, b.id);
  assert.equal(mergeRecords([a], [b, { junk: 1 }]).records.length, 1);
  const box = await encrypt([a], 'pass');
  assert.deepEqual(await decrypt(box, 'pass'), [a]);
  await assert.rejects(decrypt(box, 'wrong'));
});
