// Memory record model shared by CLI and dashboard.
export const KINDS = ['snapshot', 'db-version', 'ai-exchange', 'decision', 'rejected', 'test-result', 'bug', 'change-report', 'link'];
const canonical = v => Array.isArray(v) ? `[${v.map(canonical).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',')}}` : JSON.stringify(v ?? null);
export async function sha256hex(text) {
  const d = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
export async function makeRecord({ kind, data, source, commit_sha = null, db_version = null, task_id = null, confidence = 'unverified', status = 'open', created_at }) {
  if (!KINDS.includes(kind)) throw new Error('unknown kind: ' + kind);
  if (!source) throw new Error('source required');
  const id = await sha256hex(canonical({ kind, data, commit_sha, db_version, task_id }));
  return { id, kind, data, source, commit_sha, db_version, task_id, confidence, status, created_at: created_at || new Date().toISOString() };
}
export function mergeRecords(existing, incoming) {
  const map = new Map(existing.map(r => [r.id, r]));
  let added = 0, rejected = 0;
  for (const r of incoming) {
    if (!r || typeof r.id !== 'string' || !KINDS.includes(r.kind) || !r.source || !r.created_at) { rejected++; continue; }
    if (!map.has(r.id)) { map.set(r.id, r); added++; }
  }
  return { records: [...map.values()], added, rejected };
}
// Optional passphrase encryption for exports (AES-256-GCM, PBKDF2-SHA256).
const b64 = u => { let s = ''; for (const c of u) s += String.fromCharCode(c); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function key(pass, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function encrypt(obj, pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(pass, salt), new TextEncoder().encode(JSON.stringify(obj)));
  return { pib_encrypted: 1, salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(ct)) };
}
export async function decrypt(box, pass) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, await key(pass, unb64(box.salt)), unb64(box.data));
  return JSON.parse(new TextDecoder().decode(pt));
}
