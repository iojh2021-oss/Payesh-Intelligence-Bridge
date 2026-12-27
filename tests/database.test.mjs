import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeDatabase, diffDb } from '../src/database.mjs';
import { dbFiles, keys, pem } from './helpers.mjs';
import { generateKeyPairSync } from 'node:crypto';

const problems = (f, k = keys) => analyzeDatabase(f, k).problems.join(' | ');

test('a correctly signed database passes', () => {
  const r = analyzeDatabase(dbFiles(), keys);
  assert.deepEqual(r.problems, []);
  assert.equal(r.signatures.ecdsa.status, 'valid');
  assert.equal(r.signatures.mldsa65.status, 'valid');
});
test('tampered database file is caught', () => {
  const f = dbFiles(); f.db = Buffer.from(f.db.toString().replace('evil.example', 'good.example'));
  assert.match(problems(f), /integrity check failed: manifest/);
});
test('tampered manifest breaks both signatures', () => {
  const f = dbFiles(); f.manifest = Buffer.from(f.manifest.toString() + ' ');
  assert.match(problems(f), /ecdsa signature invalid.*mldsa65 signature invalid/);
});
test('a different key, a missing signature and a missing key are never "valid"', () => {
  const other = pem(generateKeyPairSync('ec', { namedCurve: 'P-256' }));
  assert.match(problems(dbFiles(), { ...keys, ecdsa: other }), /ecdsa signature invalid/);
  const f = dbFiles(); f.sigPq = null;
  assert.match(problems(f), /mldsa65 signature missing/);
  assert.equal(analyzeDatabase(dbFiles(), { ecdsa: null, mldsa: 'junk' }).signatures.mldsa65.status, 'unverifiable');
});
test('broken and incomplete input does not crash', () => {
  assert.match(problems({ manifest: null, db: null }), /missing/);
  const f = dbFiles(); f.db = Buffer.from('{"schema":');
  assert.match(problems(f), /invalid JSON/);
});
test('records the Android parser would drop are reported', () => {
  const r = analyzeDatabase(dbFiles(3, d => { d.hashes.nothex = 'x'; }), keys);
  assert.equal(r.app_parser_dropped.hashes, 1);
});
test('mass removal raises an alert', () => {
  const big = n => ({ domains: Object.fromEntries(Array.from({ length: n }, (_, i) => [`d${i}.example`, 'x'])) });
  assert.equal(diffDb(big(500), big(400)).domains.alert, true);
  assert.equal(diffDb(big(500), big(495)).domains.alert, false);
});
