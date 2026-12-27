import { generateKeyPairSync, sign } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { sha256 } from '../src/util.mjs';

export const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' });
export const pq = generateKeyPairSync('ml-dsa-65');
export const pem = k => k.publicKey.export({ type: 'spki', format: 'pem' });
export const keys = { ecdsa: pem(ec), mldsa: pem(pq) };

export function dbFiles(version = 2, edit = () => {}) {
  const db = { schema: 2, version, hashes: { ['a'.repeat(64)]: 'X' }, packages: { 'com.bad.app': 'X' }, certs: {}, domains: { 'evil.example': 'X' }, entry_names: {}, patterns: {}, rules: [{ id: 'r1' }] };
  edit(db);
  const bytes = Buffer.from(JSON.stringify(db));
  const manifest = Buffer.from(JSON.stringify({ schema: 2, version, generated: '2026-01-01T00:00:00Z', min_app: 1, files: [{ name: 'av-db.json', sha256: sha256(bytes), size: bytes.length }],
    counts: Object.fromEntries(['hashes', 'packages', 'certs', 'domains', 'entry_names', 'patterns'].map(k => [k, Object.keys(db[k]).length]).concat([['rules', db.rules.length]])), sources: [{ name: 'test', status: 'ok', count: 1 }] }));
  return { db: bytes, manifest, checksums: Buffer.from(`${sha256(bytes)}  av-db.json\n`),
    sig: Buffer.from(sign('sha256', manifest, ec.privateKey).toString('base64')), sigPq: Buffer.from(sign(null, manifest, pq.privateKey).toString('base64')) };
}

const g = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd, stdio: 'pipe' }).toString().trim();
const put = (root, files) => { for (const [p, c] of Object.entries(files)) { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), c); } };
/** A miniature Payesh repository with main and av-db branches and test-only keys. */
export function fixtureRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'pib-fixture-'));
  g(dir, 'init', '-q', '-b', 'main');
  put(dir, {
    'README.md': '# fixture\n', 'app/src/main/assets/av-pub.pem': keys.ecdsa, 'app/src/main/assets/av-pub-mldsa65.pem': keys.mldsa,
    'app/src/main/assets/av-db.json': '{"schema":2,"version":1,"hashes":{}}',
    'app/src/main/java/app/payesh/AvDb.kt': 'object AvDbStore {}\n', 'app/src/main/java/app/payesh/MainVM.kt': 'class MainVM { val x = AvDbStore }\n',
    '.github/workflows/build.yml': 'name: B\non:\n  push:\npermissions:\n  contents: write\njobs:\n  b:\n    steps:\n      - uses: actions/checkout@v4\n        continue-on-error: true\n',
  });
  g(dir, 'add', '-A'); g(dir, 'commit', '-qm', 'init');
  g(dir, 'checkout', '-q', '--orphan', 'av-db'); g(dir, 'rm', '-rqf', '.');
  const publish = (version, edit) => {
    const f = dbFiles(version, edit);
    put(dir, { 'av-db.json': f.db, 'manifest.json': f.manifest, 'checksums.txt': f.checksums, 'manifest.sig': f.sig, 'manifest.sig.mldsa': f.sigPq });
    g(dir, 'add', 'av-db.json', 'manifest.json', 'checksums.txt', 'manifest.sig', 'manifest.sig.mldsa'); g(dir, 'commit', '-qm', 'db ' + version);
  };
  publish(1); publish(2, d => { d.domains['two.example'] = 'Y'; });
  g(dir, 'checkout', '-q', 'main');
  return { dir, git: (...a) => g(dir, ...a), put: files => put(dir, files) };
}
