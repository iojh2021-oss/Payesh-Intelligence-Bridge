// Read-only access to the source repository through a local bare mirror. Nothing here can push.
import { existsSync } from 'node:fs';
import { git, gitText } from './util.mjs';
import { sensitivity } from '../web/lib/common.js';

export function sync(source, dir) {
  if (/^https?:\/\/[^/]*@/.test(source)) throw new Error('credentials must not be embedded in the source URL');
  if (!existsSync(dir)) {
    git(process.cwd(), ['clone', '--bare', '--', source, dir]);
    git(dir, ['remote', 'set-url', '--push', 'origin', 'DISABLED-read-only']);
  }
  git(dir, ['fetch', '--prune', '--no-tags', source, '+refs/heads/*:refs/heads/*']);
  return dir;
}
export function head(dir, branch) {
  try {
    const [sha, date, subject] = gitText(dir, ['log', '-1', '--format=%H%x00%cI%x00%s', `refs/heads/${branch}`, '--']).trim().split('\0');
    return { branch, sha, date, subject };
  } catch { return null; }
}
export const tree = (dir, sha) => gitText(dir, ['ls-tree', '-r', '-l', '-z', sha]).split('\0').filter(Boolean).map(rec => {
  const [meta, path] = rec.split('\t');
  const [mode, , blob, size] = meta.split(/\s+/);
  return { path, mode, blob, size: Number(size) };
});
export function blob(dir, sha, path) {
  try { return git(dir, ['cat-file', 'blob', `${sha}:${path}`]); } catch { return null; }
}
export const history = (dir, branch, n = 20) => gitText(dir, ['log', `-${n}`, '--format=%H%x00%cI%x00%s', `refs/heads/${branch}`, '--']).trim().split('\n').filter(Boolean)
  .map(l => { const [sha, date, subject] = l.split('\0'); return { sha, date, subject }; });
export function changes(dir, from, to) {
  if (!from || from === to) return { from, to, files: [], commits: [] };
  try { git(dir, ['cat-file', '-e', `${from}^{commit}`]); } catch { return { from, to, files: [], commits: [], error: 'previous commit is not available (history rewritten?)' }; }
  const parts = gitText(dir, ['diff', '--no-renames', '--name-status', '-z', from, to]).split('\0').filter(Boolean);
  const files = [];
  for (let i = 0; i < parts.length; i += 2) files.push({ status: parts[i], path: parts[i + 1], sensitive: sensitivity(parts[i + 1]) });
  const commits = gitText(dir, ['log', '-50', '--format=%H%x00%s', `${from}..${to}`]).trim().split('\n').filter(Boolean)
    .map(l => { const [sha, subject] = l.split('\0'); return { sha, subject }; });
  let rewritten = false;
  try { git(dir, ['merge-base', '--is-ancestor', from, to]); } catch { rewritten = true; }
  return { from, to, files, commits, rewritten };
}
