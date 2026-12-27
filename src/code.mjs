import { blob } from './repo.mjs';

const AREAS = [
  ['ci', /^\.github\//], ['tests', /(^|\/)test(s)?\/|Test\.kt$|(^|\/)test_/], ['docs', /\.md$/i], ['database-pipeline', /^av-db\//], ['ml', /^ml\/|\/(Ml\w+|AvMl)\.kt$/],
  ['rust-engine', /\.rs$|Cargo\./], ['db-update-signature', /(AvDb|MlDsa|AppUpdater|Pq)\.kt$/], ['quarantine-crypto', /(Vault\w*|Quarantine\w*|Aead|PqSeal|Secrets|AppLock)\.kt$/],
  ['realtime-guard', /(AvGuard|GuardService)\.kt$/], ['network-vpn', /(PayeshVpnService|DnsProxy|Firewall|NetScan|Pkt|Sniff|Blocker|Tracker)\.kt$/],
  ['antivirus-engine', /(AvEngine|AvState|DeepScan|Dedup|NativeEngine)\.kt$/], ['android-ui', /(Ui|UI|MainActivity|MainVM|Nav|Splash|\w+Card\w*)\.kt$|Ui\.kt$/],
  ['android-other', /\.kt$/], ['build', /gradle|proguard|AndroidManifest/], ['tools', /^tools\//],
];
export const areaOf = p => (AREAS.find(([, re]) => re.test(p)) || ['other'])[0];
const TEXT = /\.(kt|kts|rs|py|yml|yaml|md|xml|json|toml|sh|properties|pro|pem|txt)$|\.gitignore$/;

export function analyzeWorkflow(path, text) {
  const w = { path, name: null, write_permissions: [], schedules: [], secrets: [], continue_on_error: [], unpinned_actions: [], triggers: [] };
  text.split('\n').forEach((l, i) => {
    const line = i + 1;
    let m;
    if (!w.name && (m = l.match(/^name:\s*(.+)/))) w.name = m[1].trim();
    if ((m = l.match(/^\s+([\w-]+):\s*write\b/))) w.write_permissions.push({ scope: m[1], line });
    if ((m = l.match(/cron:\s*["']([^"']+)["']/))) w.schedules.push({ cron: m[1], line });
    for (const s of l.matchAll(/secrets\.([A-Z0-9_]+)/g)) if (!w.secrets.some(x => x.name === s[1])) w.secrets.push({ name: s[1], line });
    if (/^\s*continue-on-error:\s*true/.test(l)) w.continue_on_error.push(line);
    if ((m = l.match(/uses:\s*([^\s#]+)@([^\s#]+)/)) && !/^[0-9a-f]{40}$/.test(m[2])) w.unpinned_actions.push({ action: `${m[1]}@${m[2]}`, line });
    if ((m = l.match(/^\s{2}(push|schedule|workflow_dispatch|pull_request|pull_request_target):/))) w.triggers.push(m[1]);
  });
  return w;
}

export function analyzeCode(dir, sha, entries) {
  const files = [], lineCounts = {}, texts = new Map();
  for (const e of entries) {
    let lines = 0;
    if (TEXT.test(e.path) && e.size < 2_000_000 && e.mode !== '120000') {
      const t = blob(dir, sha, e.path)?.toString('utf8') ?? '';
      texts.set(e.path, t);
      lines = t ? t.split('\n').length - (t.endsWith('\n') ? 1 : 0) : 0;
    }
    lineCounts[e.path] = lines;
    files.push({ path: e.path, size: e.size, lines, area: areaOf(e.path) });
  }
  const symbols = [], owner = new Map();
  for (const [path, t] of texts) {
    const re = path.endsWith('.kt') ? /^(?:(?:internal|private|data|sealed|enum|open|abstract|public)\s+)*(class|object|interface)\s+([A-Z]\w*)/
      : path.endsWith('.rs') ? /^\s*(?:pub(?:\([\w]+\))?\s+)?(?:unsafe\s+)?(?:extern\s+"\w+"\s+)?(fn|struct|enum)\s+(\w+)/
      : path.endsWith('.py') ? /^(def|class)\s+(\w+)/ : null;
    if (!re) continue;
    t.split('\n').forEach((l, i) => {
      const m = l.match(re);
      if (!m) return;
      symbols.push({ path, line: i + 1, kind: m[1], name: m[2] });
      if (path.endsWith('.kt') && !/\bprivate\b/.test(m[0])) owner.set(m[2], path);
    });
  }
  const dependencies = {};
  for (const [path, t] of texts) {
    if (!path.endsWith('.kt')) continue;
    const words = new Set(t.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').match(/\b[A-Z]\w*\b/g) || []);
    const deps = [...new Set([...words].map(w => owner.get(w)).filter(p => p && p !== path))].sort();
    if (deps.length) dependencies[path] = deps;
  }
  const workflows = [...texts].filter(([p]) => /^\.github\/workflows\/.+\.ya?ml$/.test(p)).map(([p, t]) => analyzeWorkflow(p, t));
  const tests = [...texts].map(([path, t]) => ({ path, count: path.endsWith('.kt') ? (t.match(/^\s*@Test\b/gm) || []).length
    : path.endsWith('.rs') ? (t.match(/^\s*#\[test\]/gm) || []).length : /(^|\/)test_\w+\.py$/.test(path) ? (t.match(/^\s*def test_/gm) || []).length : 0 })).filter(x => x.count);
  // Comments that point at files which are not in the tree (stale or unpublished components)
  const missing_references = [];
  for (const [path, t] of texts) if (path.endsWith('.py')) t.split('\n').forEach((l, i) => {
    for (const m of l.matchAll(/\b((?:av-db|ml|tools)\/[\w./-]+\.(?:py|sh))\b/g))
      if (!(m[1] in lineCounts) && !missing_references.some(x => x.ref === m[1])) missing_references.push({ ref: m[1], path, line: i + 1 });
  });
  return { files, lineCounts, symbols, dependencies, workflows, tests, missing_references };
}
