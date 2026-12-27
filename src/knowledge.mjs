/** Turns the analysis into small sourced facts, so the whole repository never has to be re-sent to a chat. */
export function buildKnowledge({ snapshot, code, database, model }) {
  const facts = [];
  const add = (area, text, path, line, confidence = 'parsed', branch = 'main') => facts.push({
    id: `F${String(facts.length + 1).padStart(4, '0')}`, area, text, confidence, date: snapshot.taken_at,
    source: { path, line: line ?? null, branch, commit: branch === 'main' ? snapshot.main.sha : branch === 'av-db' ? snapshot.db?.sha : snapshot.model?.sha } });
  add('repo', `${code.files.length} files on main; last commit: ${snapshot.main.subject} (${snapshot.main.date})`, 'README.md', null, 'verified');
  const byArea = {};
  for (const f of code.files) (byArea[f.area] ||= []).push(f.path);
  for (const [a, paths] of Object.entries(byArea)) add('code', `area ${a}: ${paths.join(', ')}`, paths[0], null);
  for (const [p, d] of Object.entries(code.dependencies)) add('code', `${p.split('/').pop()} references ${d.map(x => x.split('/').pop()).join(', ')}`, p, null);
  for (const t of code.tests) add('test', `${t.count} declared test(s); results are NOT known to PIB`, t.path, null);
  for (const w of code.workflows) {
    add('workflow', `workflow "${w.name}" triggers: ${w.triggers.join(', ')}`, w.path, 1);
    for (const p of w.write_permissions) add('workflow', `grants ${p.scope}: write`, w.path, p.line);
    for (const l of w.continue_on_error) add('workflow', 'step has continue-on-error: true (failure does not fail the job)', w.path, l);
    for (const s of w.secrets) add('workflow', `uses secret named ${s.name} (value is never read by PIB)`, w.path, s.line);
    for (const u of w.unpinned_actions) add('workflow', `action pinned by tag/branch, not commit SHA: ${u.action}`, w.path, u.line);
  }
  for (const m of code.missing_references) add('code', `mentions ${m.ref}, which is not in the main tree`, m.path, m.line);
  if (database) {
    const d = database, b = 'av-db';
    add('database', `database version ${d.version}, schema ${d.schema}, generated ${d.generated}, ${d.size} bytes, sha256 ${d.sha256}`, 'manifest.json', null, 'verified', b);
    add('database', `record counts: ${Object.entries(d.counts).map(([k, v]) => `${k}=${v}`).join(', ')}`, 'av-db.json', null, 'verified', b);
    add('database', `checksum checks: ${JSON.stringify(d.checksum)}`, 'checksums.txt', null, 'verified', b);
    add('database', `signature checks by node:crypto: ECDSA=${d.signatures.ecdsa?.status}, ML-DSA-65=${d.signatures.mldsa65?.status}`, 'manifest.json', null, 'verified', b);
    for (const s of d.sources) add('database', `source ${s.name}: status=${s.status}, count=${s.count}`, 'manifest.json', null, 'parsed', b);
    if (d.previous) add('database', `compared with version ${d.previous.version}: ${Object.entries(d.previous.diff).filter(([, v]) => v.added || v.removed).map(([k, v]) => `${k} +${v.added}/-${v.removed}`).join(', ') || 'no record changes'}`, 'av-db.json', null, 'verified', b);
    if (d.bundled_asset) add('database', `asset bundled on main is version ${d.bundled_asset.version} with ${d.bundled_asset.counts.hashes} hashes and ${d.bundled_asset.counts.domains} domains; the database inside a built APK is unknown until the APK is inspected`, 'app/src/main/assets/av-db.json', null, 'verified');
    for (const p of [...d.problems, ...d.warnings]) add('database', `issue: ${p}`, 'manifest.json', null, 'verified', b);
  }
  if (model?.report) add('model', `ML model report (self-reported by the training pipeline): benign=${model.report.n_benign}, malware=${model.report.n_malware}, test_auc=${model.report.test_auc}, tpr=${model.report.test_tpr}, fpr=${model.report.test_fpr}, published=${model.report.published}`, 'report.json', null, 'claimed', 'ml-model');
  const files = { ...code.lineCounts };
  for (const f of facts) if (!(f.source.path in files)) files[f.source.path] = 0;
  return { schema: 1, main_sha: snapshot.main.sha, db_sha: snapshot.db?.sha ?? null, db_version: database?.version ?? null, facts, files };
}
