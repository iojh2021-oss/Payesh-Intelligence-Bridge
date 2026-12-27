// Deterministic database checks. No AI involvement: cryptography is done by node:crypto (OpenSSL).
import { createPublicKey, verify } from 'node:crypto';
import { blob, history } from './repo.mjs';
import { sha256 } from './util.mjs';

export const CATEGORIES = ['hashes', 'packages', 'certs', 'domains', 'entry_names', 'patterns', 'rules'];
const HEX64 = /^[0-9a-f]{64}$/;
// Mirrors the record filters of AvDb.parse() in app/src/main/java/app/payesh/AvDb.kt
const APP_FILTERS = {
  hashes: k => HEX64.test(k),
  packages: k => k.length >= 3 && k.length <= 200 && k.includes('.'),
  certs: k => /^([0-9a-f]{40}|[0-9a-f]{64})$/.test(k),
  domains: k => k.length >= 4 && k.length <= 253 && k.includes('.') && /^[a-z0-9]([a-z0-9.-]{1,251})[a-z0-9]$/.test(k),
  entry_names: k => k.length >= 3 && k.length <= 120 && !k.includes('/'),
  patterns: k => k.length >= 6 && k.length <= 200,
};
const keysOf = (db, c) => c === 'rules' ? (Array.isArray(db?.rules) ? db.rules.map(r => String(r?.id ?? '')) : []) : Object.keys(db?.[c] ?? {});
export const countRecords = db => Object.fromEntries(CATEGORIES.map(c => [c, keysOf(db, c).length]));

export function diffDb(oldDb, newDb) {
  return Object.fromEntries(CATEGORIES.map(c => {
    const a = new Set(keysOf(oldDb, c)), b = new Set(keysOf(newDb, c));
    const added = [...b].filter(k => !a.has(k)), removed = [...a].filter(k => !b.has(k));
    return [c, { before: a.size, after: b.size, added: added.length, removed: removed.length, sample_added: added.slice(0, 5), sample_removed: removed.slice(0, 5),
      alert: a.size > 0 && removed.length > Math.max(20, Math.floor(a.size / 10)) }];
  }));
}

export const fingerprint = pem => sha256(createPublicKey(pem).export({ type: 'spki', format: 'der' }));

/** status: valid | invalid | missing | unverifiable (never reported as valid unless really checked) */
export function checkSignature(kind, data, sigFile, pem) {
  if (!sigFile) return { status: 'missing' };
  if (!pem) return { status: 'unverifiable', reason: 'no public key' };
  let key;
  try { key = createPublicKey(pem); } catch (e) { return { status: 'unverifiable', reason: `this Node (${process.version}) cannot load the key: ${e.code || e.message}; Node >= 24 is needed for ML-DSA` }; }
  const want = kind === 'ecdsa' ? 'ec' : 'ml-dsa-65';
  if (key.asymmetricKeyType !== want) return { status: 'unverifiable', reason: `this Node (${process.version}) does not report a ${want} key; Node >= 24 is needed for ML-DSA` };
  const sig = Buffer.from(sigFile.toString('utf8').trim(), 'base64');
  try { return { status: verify(kind === 'ecdsa' ? 'sha256' : null, data, key, sig) ? 'valid' : 'invalid', bytes: sig.length }; }
  catch (e) { return { status: 'invalid', reason: e.message }; }
}

export function loadKeys(dir, mainSha, pinned = {}) {
  const read = p => blob(dir, mainSha, p)?.toString('utf8') ?? null;
  const keys = { ecdsa: read('app/src/main/assets/av-pub.pem'), mldsa: read('app/src/main/assets/av-pub-mldsa65.pem') };
  const problems = [];
  for (const [path, want] of Object.entries(pinned)) {
    const pem = read(path);
    let got = null;
    try { got = pem && fingerprint(pem); } catch { /* reported by checkSignature */ got = 'unreadable'; }
    if (got !== want && got !== 'unreadable') problems.push(`public key changed or removed: ${path}`);
  }
  return { keys, problems };
}

export function analyzeDatabase(files, keys) {
  const { manifest: mb, db: dbBytes, checksums, sig, sigPq } = files;
  const problems = [], warnings = [];
  const out = { problems, warnings, signatures: {}, counts: {}, sources: [] };
  if (!mb || !dbBytes) { problems.push('manifest.json or av-db.json is missing'); return out; }
  let man, db;
  try { man = JSON.parse(mb.toString('utf8')); db = JSON.parse(dbBytes.toString('utf8')); } catch (e) { problems.push('invalid JSON: ' + e.message); return out; }
  if (![1, 2].includes(man?.schema) || ![1, 2].includes(db?.schema)) problems.push('unsupported schema');
  if (!Number.isInteger(man.version)) problems.push('manifest version is not an integer');
  if (man.version !== db.version) problems.push(`version mismatch: manifest ${man.version}, database ${db.version}`);
  Object.assign(out, { schema: man.schema, version: man.version, generated: man.generated, min_app: man.min_app, size: dbBytes.length, sha256: sha256(dbBytes), sources: Array.isArray(man.sources) ? man.sources : [] });
  const entry = (Array.isArray(man.files) ? man.files : []).find(f => f?.name === 'av-db.json');
  out.checksum = { manifest: entry?.sha256 === out.sha256, size: entry?.size === dbBytes.length,
    checksums_txt: checksums ? checksums.toString('utf8').split('\n').some(l => l.trim().endsWith('av-db.json') && l.trim().startsWith(out.sha256)) : false };
  for (const [k, v] of Object.entries(out.checksum)) if (!v) problems.push(`integrity check failed: ${k}`);
  out.counts = countRecords(db);
  out.manifest_counts = man.counts || {};
  for (const [k, v] of Object.entries(out.manifest_counts)) if (out.counts[k] !== v) problems.push(`count mismatch for ${k}: manifest ${v}, file ${out.counts[k]}`);
  out.app_parser_dropped = {};
  for (const [c, ok] of Object.entries(APP_FILTERS)) {
    const dropped = keysOf(db, c).filter(k => !ok(k.toLowerCase())).length;
    out.app_parser_dropped[c] = dropped;
    if (dropped) warnings.push(`${dropped} ${c} record(s) would be ignored by the Android parser`);
  }
  out.signatures = { ecdsa: checkSignature('ecdsa', mb, sig, keys.ecdsa), mldsa65: checkSignature('mldsa', mb, sigPq, keys.mldsa) };
  for (const [k, v] of Object.entries(out.signatures)) {
    if (v.status === 'invalid' || v.status === 'missing') problems.push(`${k} signature ${v.status}`);
    if (v.status === 'unverifiable') warnings.push(`${k} signature NOT verified: ${v.reason}`);
  }
  for (const s of out.sources) if (s.status !== 'ok') warnings.push(`source ${s.name}: ${s.status}`);
  return out;
}

const dbFiles = (dir, sha) => ({ manifest: blob(dir, sha, 'manifest.json'), db: blob(dir, sha, 'av-db.json'), checksums: blob(dir, sha, 'checksums.txt'),
  sig: blob(dir, sha, 'manifest.sig'), sigPq: blob(dir, sha, 'manifest.sig.mldsa') });
const parse = b => { try { return JSON.parse(b.toString('utf8')); } catch { return null; } };

export function analyzeDbBranch(dir, branch, keys, mainAsset) {
  const log = history(dir, branch, 2);
  const cur = dbFiles(dir, log[0].sha);
  const out = analyzeDatabase(cur, keys);
  out.commit = log[0].sha;
  const db = cur.db && parse(cur.db);
  if (log[1] && db) {
    const prev = dbFiles(dir, log[1].sha), prevDb = prev.db && parse(prev.db);
    if (prevDb) {
      out.previous = { commit: log[1].sha, version: prevDb.version, diff: diffDb(prevDb, db) };
      if (db.version < prevDb.version) out.problems.push('version went backwards (rollback)');
      for (const [c, d] of Object.entries(out.previous.diff)) if (d.alert) out.problems.push(`more than 10% of ${c} records were removed`);
    }
  } else out.warnings.push('no previous database version available for comparison');
  const asset = mainAsset && parse(mainAsset);
  out.bundled_asset = asset ? { version: asset.version, updated: asset.updated, counts: countRecords(asset), same_as_live: sha256(mainAsset) === out.sha256,
    note: 'Asset on the main branch. A built APK may contain a different database (the CI bundling step is best-effort); inspect the APK to know.' } : null;
  return out;
}

export function analyzeModel(dir, branch, keys) {
  const log = history(dir, branch, 1);
  const get = p => blob(dir, log[0].sha, p);
  const model = get('model.pmlm'), report = get('report.json');
  if (!model) return { commit: log[0].sha, problems: ['model.pmlm missing'], warnings: [] };
  const signatures = { ecdsa: checkSignature('ecdsa', model, get('model.pmlm.sig'), keys.ecdsa), mldsa65: checkSignature('mldsa', model, get('model.pmlm.sig.mldsa'), keys.mldsa) };
  const problems = [], warnings = [];
  for (const [k, v] of Object.entries(signatures)) (v.status === 'unverifiable' ? warnings : v.status === 'valid' ? [] : problems).push(`model ${k} signature ${v.status}`);
  const r = report ? parse(report) : null;
  return { commit: log[0].sha, size: model.length, sha256: sha256(model), signatures, report: r, problems, warnings };
}
