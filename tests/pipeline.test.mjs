import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyze } from '../src/pipeline.mjs';
import { apply, check } from '../src/proposals.mjs';
import { audit, verifyAudit, gitText } from '../src/util.mjs';
import { fixtureRepo } from './helpers.mjs';

const fx = fixtureRepo();
const tmp = mkdtempSync(join(tmpdir(), 'pib-run-'));
const opts = { config: { source: fx.dir, mainBranch: 'main', dbBranch: 'av-db', modelBranch: 'ml-model', pinnedKeys: {} }, out: join(tmp, 'reports'), cache: join(tmp, 'cache.git'), state: join(tmp, 'state') };
const json = n => JSON.parse(readFileSync(join(opts.out, 'latest', n + '.json')));
const refs = () => fx.git('for-each-ref');

test('first run builds a sourced snapshot; second run is skipped', async () => {
  const before = refs();
  assert.equal((await analyze(opts)).status, 'ok');
  assert.equal((await analyze(opts)).skipped, true);
  assert.equal(refs(), before, 'source repository must not change');
  assert.equal(json('database').previous.diff.domains.added, 1);
  assert.equal(json('database').bundled_asset.same_as_live, false);
  assert.ok(json('knowledge').facts.every(f => f.source.path && f.source.commit && f.confidence));
  assert.deepEqual(json('code').dependencies['app/src/main/java/app/payesh/MainVM.kt'], ['app/src/main/java/app/payesh/AvDb.kt']);
  assert.deepEqual(json('code').workflows[0].continue_on_error, [10]);
});
test('workflow change is flagged', async () => {
  fx.put({ '.github/workflows/build.yml': 'name: B2\n' }); fx.git('commit', '-qam', 'ci');
  const r = await analyze(opts);
  assert.equal(r.status, 'attention');
  assert.match(r.attention.join(), /workflow\/CI changed/);
});
test('a replaced public key halts', async () => {
  const r = await analyze({ ...opts, force: true, config: { ...opts.config, pinnedKeys: { 'app/src/main/assets/av-pub.pem': '0'.repeat(64) } } });
  assert.equal(r.status, 'halt');
});

const diff = (path, from, to) => `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -1 +1 @@\n-${from}\n+${to}\n`;
const proposal = (patch, id = 'p1') => ({ id, title: 't', base_sha: fx.git('rev-parse', 'main'), patch });
const okApproval = info => ({ decision: 'approved', proposal_id: info.id, patch_sha256: info.patch_sha256, base_sha: info.base_sha, approved_by: 'me', acknowledged_sensitive: info.sensitive });

test('proposal needs a matching approval and stays on a local branch', async () => {
  await analyze({ ...opts, force: true });
  const p = proposal(diff('app/src/main/java/app/payesh/AvDb.kt', 'object AvDbStore {}', 'object AvDbStore { }'));
  const info = check(p, opts.cache);
  assert.deepEqual(info.sensitive, ['app/src/main/java/app/payesh/AvDb.kt']);
  const work = join(tmp, 'work'), before = refs();
  assert.throws(() => apply(p, { ...okApproval(info), patch_sha256: 'x' }, opts.cache, work), /patch changed/);
  assert.throws(() => apply(p, { ...okApproval(info), acknowledged_sensitive: [] }, opts.cache, work), /not acknowledged/);
  assert.throws(() => apply(p, null, opts.cache, work), /approval rejected/);
  const r = apply(p, okApproval(info), opts.cache, work);
  assert.equal(gitText(r.dir, ['rev-parse', '--abbrev-ref', 'HEAD']).trim(), 'pib/p1');
  assert.equal(gitText(r.dir, ['remote']).trim(), '', 'no remote, nothing can be pushed');
  assert.equal(refs(), before);
});
test('database, key and symlink patches are refused', () => {
  assert.throws(() => check(proposal(diff('app/src/main/assets/av-db.json', '{"schema":2,"version":1,"hashes":{}}\n\\ No newline at end of file', '{}')), opts.cache), /forbidden/);
  assert.throws(() => check(proposal('diff --git a/x.pem b/x.pem\nnew file mode 100644\n--- /dev/null\n+++ b/x.pem\n@@ -0,0 +1 @@\n+k\n'), opts.cache), /forbidden/);
  assert.throws(() => check(proposal('diff --git a/l b/l\nnew file mode 120000\n--- /dev/null\n+++ b/l\n@@ -0,0 +1 @@\n+/etc/passwd\n\\ No newline at end of file\n'), opts.cache), /symlink/);
  assert.throws(() => check(proposal('diff --git a/../e b/../e\nnew file mode 100644\n--- /dev/null\n+++ b/../e\n@@ -0,0 +1 @@\n+k\n'), opts.cache));
  assert.throws(() => check({ ...proposal('x'), id: '../x' }, opts.cache), /id/);
});
test('editing the audit log is detected', () => {
  const log = join(tmp, 'a.jsonl'); audit(log, 'one'); audit(log, 'two');
  assert.equal(verifyAudit(log).ok, true);
  writeFileSync(log, readFileSync(log, 'utf8').replace('one', 'uno'));
  assert.equal(verifyAudit(log).ok, false);
});
