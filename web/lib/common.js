// Pure helpers shared by the CLI (Node) and the dashboard (browser).
export const SENSITIVE = [
  [/^\.github\//, 'workflow / CI'],
  [/(^|\/)av-db\.json$|^av-db\/custom\.json$/, 'threat database'],
  [/\.(pem|sig|mldsa|keystore|jks)$/i, 'key or signature'],
  [/^av-db\//, 'database pipeline'],
  [/(^|\/)(build|settings)\.gradle(\.kts)?$|gradle\.properties$|proguard-rules\.pro$|gradle\/wrapper/, 'build configuration'],
  [/(^|\/)Cargo\.(toml|lock)$|(^|\/)build\.rs$/, 'Rust dependencies / build'],
  [/AndroidManifest\.xml$/, 'Android manifest'],
  [/(AvDb|MlDsa|Pq|PqSeal|Secrets|Aead|Vault|AppUpdater)\.kt$|integrity\.rs$/, 'verification / crypto code'],
  [/^tools\//, 'release tooling'],
  [/\.kt$/, 'Kotlin source'],
  [/\.rs$/, 'Rust source'],
];
export const sensitivity = path => (SENSITIVE.find(([re]) => re.test(path)) || [])[1] || null;

// A patch may never touch these: no AI suggestion reaches the database, keys or signatures.
export const FORBIDDEN = /(^|\/)av-db\.json$|^av-db\/custom\.json$|\.(pem|sig|mldsa|keystore|jks)$|(^|\/)\.git(\/|$)|(^|\/)\.gitattributes$|(^|\/)\.gitmodules$/i;

const SECRET_PATTERNS = [
  /\bgh[pousr]_[A-Za-z0-9]{30,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{40,}/g,
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g,
  /\bAKIA[0-9A-Z]{16}/g,
  /\bsk-[A-Za-z0-9_-]{24,}/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{24,}/g,
];
export function redact(text) {
  let hits = 0;
  for (const re of SECRET_PATTERNS) text = text.replace(re, () => { hits++; return '[REDACTED]'; });
  return { text, hits };
}
