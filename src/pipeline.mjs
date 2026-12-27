import { join } from 'node:path';
import * as repo from './repo.mjs';
import { analyzeDbBranch, analyzeModel, loadKeys } from './database.mjs';
import { analyzeCode } from './code.mjs';
import { buildKnowledge } from './knowledge.mjs';
import { renderReport } from './report.mjs';
import { audit, readJson, writeFile } from './util.mjs';
import { makeRecord, mergeRecords } from '../web/lib/memory.js';

export async function analyze({ config, out = 'reports', cache = '.cache/source.git', state = 'state', force = false }) {
  repo.sync(config.source, cache);
  const main = repo.head(cache, config.mainBranch);
  if (!main) throw new Error(`branch ${config.mainBranch} not found`);
  const dbHead = repo.head(cache, config.dbBranch), modelHead = repo.head(cache, config.modelBranch);
  const latest = join(out, 'latest');
  const prev = readJson(join(latest, 'snapshot.json'), null);
  if (!force && prev && prev.main.sha === main.sha && prev.db?.sha === dbHead?.sha && prev.model?.sha === modelHead?.sha)
    return { skipped: true, reason: 'these commits were already analyzed', status: prev.status };

  const entries = repo.tree(cache, main.sha);
  const code = analyzeCode(cache, main.sha, entries);
  const { keys, problems: keyProblems } = loadKeys(cache, main.sha, config.pinnedKeys);
  const database = dbHead ? analyzeDbBranch(cache, config.dbBranch, keys, repo.blob(cache, main.sha, 'app/src/main/assets/av-db.json')) : null;
  const model = modelHead ? analyzeModel(cache, config.modelBranch, keys) : null;
  const changes = repo.changes(cache, prev?.main.sha, main.sha);

  const halt = [...keyProblems, ...(database?.problems ?? ['av-db branch is missing']), ...(model?.problems ?? [])];
  const attention = [...(database?.warnings ?? []), ...(model?.warnings ?? [])];
  if (changes.rewritten || changes.error) attention.push(changes.error || 'main history was rewritten');
  for (const f of changes.files) if (f.path.startsWith('.github/')) attention.push(`workflow/CI changed: ${f.path}`);

  const snapshot = { schema: 1, taken_at: new Date().toISOString(), source: config.source, main, db: dbHead, model: modelHead,
    status: halt.length ? 'halt' : attention.length ? 'attention' : 'ok', halt, attention, file_count: entries.length };
  const knowledge = buildKnowledge({ snapshot, code, database, model });
  const outputs = { snapshot, database, model, code, changes, knowledge };
  const report = renderReport(outputs);
  for (const [name, value] of Object.entries(outputs)) writeFile(join(latest, `${name}.json`), value);
  writeFile(join(latest, 'report.md'), report);
  const tag = `${main.sha.slice(0, 10)}-${dbHead?.sha.slice(0, 10) ?? 'nodb'}`;
  writeFile(join(out, 'history', `${tag}.json`), { snapshot, changes, database });
  writeFile(join(out, 'history', `${tag}.md`), report);
  // Phase zero baseline: written once, never overwritten.
  if (!readJson(join(out, 'repo-baseline.json'), null)) {
    writeFile(join(out, 'repo-baseline.json'), { snapshot, tree: entries, database, model });
    writeFile(join(out, 'repo-baseline.md'), report);
  }
  const memPath = join(out, 'memory.json');
  const records = [await makeRecord({ kind: 'snapshot', source: 'pipeline', commit_sha: main.sha, db_version: database?.version ?? null, confidence: 'verified', status: snapshot.status, data: { main: main.sha, db: dbHead?.sha ?? null } })];
  if (database) records.push(await makeRecord({ kind: 'db-version', source: 'pipeline', commit_sha: database.commit, db_version: database.version ?? null, confidence: 'verified', status: database.problems.length ? 'failed' : 'checked', data: { sha256: database.sha256, counts: database.counts } }));
  writeFile(memPath, mergeRecords(readJson(memPath, []), records).records);
  audit(join(state, 'audit.jsonl'), 'analyze', { main: main.sha, db: dbHead?.sha ?? null, status: snapshot.status });
  return { skipped: false, status: snapshot.status, halt, attention };
}
