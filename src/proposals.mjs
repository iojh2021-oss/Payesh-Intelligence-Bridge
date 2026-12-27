// Proposal engine: AI patches are only ever applied to a throw-away local clone on a new branch. Never pushed.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { git, gitText, sha256 } from './util.mjs';
import { FORBIDDEN, sensitivity, redact } from '../web/lib/common.js';

function load(p) {
  if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(p?.id ?? '')) throw new Error('proposal.id must match [a-z0-9-]');
  if (!/^[0-9a-f]{40}$/.test(p.base_sha ?? '')) throw new Error('proposal.base_sha must be a full commit SHA');
  if (typeof p.patch !== 'string' || !p.patch.trim()) throw new Error('proposal.patch is empty');
  if (redact(p.patch).hits) throw new Error('patch contains something that looks like a secret');
  return p;
}

function prepare(p, source, dir) {
  git(process.cwd(), ['clone', '--no-checkout', '--', resolve(source), dir]);
  git(dir, ['remote', 'remove', 'origin']);
  git(dir, ['checkout', '-q', '-b', `pib/${p.id}`, p.base_sha]);
  git(dir, ['apply', '--index', '--whitespace=nowarn', '-'], { input: p.patch.endsWith('\n') ? p.patch : p.patch + '\n' });
  const raw = gitText(dir, ['diff', '--cached', '--raw', '--no-renames', '-z', p.base_sha]).split('\0').filter(Boolean);
  const files = [];
  for (let i = 0; i < raw.length; i += 2) {
    const [, newMode, , , status] = raw[i].split(' ');
    const path = raw[i + 1];
    if (FORBIDDEN.test(path)) throw new Error(`forbidden file in patch: ${path}`);
    if (newMode === '120000' || newMode === '160000') throw new Error(`symlinks/submodules are not allowed: ${path}`);
    files.push({ path, status, sensitive: sensitivity(path) });
  }
  if (!files.length) throw new Error('patch changes nothing');
  return files;
}

export function check(proposal, mirror) {
  const p = load(proposal);
  const tmp = mkdtempSync(join(tmpdir(), 'pib-'));
  try {
    const files = prepare(p, mirror, join(tmp, 'w'));
    return { id: p.id, base_sha: p.base_sha, patch_sha256: sha256(p.patch), files, sensitive: files.filter(f => f.sensitive).map(f => f.path),
      diffstat: gitText(join(tmp, 'w'), ['diff', '--cached', '--stat', p.base_sha]) };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

export function verifyApproval(info, approval) {
  const errs = [];
  if (approval?.decision !== 'approved') errs.push('decision is not "approved"');
  if (approval?.proposal_id !== info.id) errs.push('proposal id differs');
  if (approval?.patch_sha256 !== info.patch_sha256) errs.push('patch changed after approval');
  if (approval?.base_sha !== info.base_sha) errs.push('base commit differs');
  if (!approval?.approved_by) errs.push('approved_by is empty');
  const missing = info.sensitive.filter(f => !(approval?.acknowledged_sensitive ?? []).includes(f));
  if (missing.length) errs.push(`sensitive files not acknowledged: ${missing.join(', ')}`);
  return errs;
}

export function apply(proposal, approval, mirror, workRoot = 'work') {
  const info = check(proposal, mirror);
  const errs = verifyApproval(info, approval);
  if (errs.length) throw new Error('approval rejected: ' + errs.join('; '));
  const dir = resolve(workRoot, proposal.id);
  if (existsSync(dir)) throw new Error(`${dir} already exists`);
  prepare(proposal, mirror, dir);
  git(dir, ['-c', 'user.name=PIB proposal', '-c', 'user.email=pib@localhost', 'commit', '-q', '-m', `PIB proposal ${proposal.id}: ${String(proposal.title ?? '').slice(0, 60)}\n\nApproved by ${approval.approved_by}`]);
  return { ...info, dir, branch: `pib/${proposal.id}`, commit: gitText(dir, ['rev-parse', 'HEAD']).trim() };
}

/** Fixed allow-list of checks. NOTE: they execute code from the patched tree, so they only run after approval, and on request. */
export function runTests(dir, files, env = {}) {
  const touched = re => files.some(f => re.test(f.path));
  const jobs = [];
  if (touched(/\.rs$|Cargo\./)) jobs.push(['cargo test', 'cargo', ['test', '--release'], 'app/src/main/rust']);
  if (touched(/^ml\//)) jobs.push(['ml self-test', 'python3', ['ml/test_ml.py'], '.']);
  if (touched(/\.py$/)) jobs.push(['python syntax', 'python3', ['-I', '-c', 'import ast,sys\nfor f in sys.argv[1:]: ast.parse(open(f,encoding="utf-8").read(),f)', ...files.filter(f => f.path.endsWith('.py') && f.status !== 'D').map(f => f.path)], '.']);
  if (touched(/\.kts?$|AndroidManifest/)) jobs.push(['gradle unit tests', 'gradle', ['testDebugUnitTest', '--no-daemon'], '.']);
  // Do not hand tokens or signing material to the code under test.
  const clean = Object.fromEntries(Object.entries({ ...process.env, ...env }).filter(([k]) => !/TOKEN|SECRET|PASSWORD|KEY/i.test(k)));
  return jobs.map(([name, cmd, args, cwd]) => {
    try { const out = execFileSync(cmd, args, { cwd: join(dir, cwd), env: clean, timeout: 1_200_000, stdio: ['ignore', 'pipe', 'pipe'] }); return { name, result: 'passed', output: out.toString().slice(-2000) }; }
    catch (e) { return { name, result: e.code === 'ENOENT' ? 'not-run (tool missing)' : 'failed', output: String(e.stderr || e.message).slice(-2000) }; }
  });
}
