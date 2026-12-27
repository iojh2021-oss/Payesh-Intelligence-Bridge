import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const sha256 = b => createHash('sha256').update(b).digest('hex');
const ENV = () => ({ ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1' });
export const git = (cwd, args, opts = {}) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'core.quotePath=false', ...args],
  { cwd, env: ENV(), maxBuffer: 256 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'], ...opts });
export const gitText = (cwd, args) => git(cwd, args).toString('utf8');
export const readJson = (p, fallback) => existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fallback;
export function writeFile(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof content === 'string' || Buffer.isBuffer(content) ? content : JSON.stringify(content, null, 2) + '\n');
}
/** Hash-chained append-only log: editing an earlier line breaks every later hash. */
export function audit(path, event, detail = {}) {
  mkdirSync(dirname(path), { recursive: true });
  const lines = existsSync(path) ? readFileSync(path, 'utf8').trim().split('\n').filter(Boolean) : [];
  const prev = lines.length ? JSON.parse(lines.at(-1)).hash : '0'.repeat(64);
  const e = { at: new Date().toISOString(), event, detail, prev };
  e.hash = sha256(prev + JSON.stringify([e.at, e.event, e.detail]));
  appendFileSync(path, JSON.stringify(e) + '\n');
  return e;
}
export function verifyAudit(path) {
  let prev = '0'.repeat(64), n = 0;
  for (const line of existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : []) {
    const e = JSON.parse(line);
    if (e.prev !== prev || e.hash !== sha256(prev + JSON.stringify([e.at, e.event, e.detail]))) return { ok: false, line: n + 1 };
    prev = e.hash; n++;
  }
  return { ok: true, entries: n };
}
