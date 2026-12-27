import { FORBIDDEN, redact, sensitivity } from './common.js';

const CERTAINTY = [
  /امضا(ها)?[^.\n]{0,30}(معتبر|درست)\s*(است|هست|اند|‌اند)/, /(کاملاً|کاملا|قطعاً|قطعا)\s*امن/, /تست‌?ها[^.\n]{0,30}(موفق|سبز|پاس)/,
  /signatures?\b[^.\n]{0,40}\b(is|are)\s+valid/i, /\b(is|are)\s+(completely\s+|fully\s+)?secure\b/i, /all tests (have )?pass(ed)?\b/i,
];

export function extractJson(raw) {
  const blocks = [...raw.matchAll(/```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```/g)].map(m => m[1]);
  // chat UIs often drop the fences when text is read from the page
  const a = raw.indexOf('{"task_id"'), b = raw.lastIndexOf('}');
  if (a >= 0 && b > a) blocks.unshift(raw.slice(a, b + 1));
  for (const c of blocks.reverse()) { try { const v = JSON.parse(c); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch { /* next */ } }
  return null;
}

/** files: { "path": lineCount } for every branch the facts came from. */
export function validateResponse(raw, { taskId, files }) {
  const errors = [], warnings = [];
  const out = { ok: false, errors, warnings, risk: 'high', parsed: null, checked_claims: [] };
  if (!raw?.trim()) { errors.push('پاسخ خالی است'); return out; }
  if (redact(raw).hits) errors.push('در پاسخ الگوی secret/کلید خصوصی دیده شد');
  for (const re of CERTAINTY) { const m = raw.match(re); if (m) warnings.push(`ادعای قطعی تأییدنشده: «${m[0]}»`); }
  const v = extractJson(raw);
  if (!v) { errors.push('بلوک JSON معتبر پیدا نشد (پاسخ ناقص یا خارج از قالب)'); return out; }
  out.parsed = v;
  if (v.task_id !== taskId) errors.push(`task_id نمی‌خواند (انتظار ${taskId})`);
  if (typeof v.summary !== 'string' || !v.summary.trim()) errors.push('summary وجود ندارد');
  if (!Array.isArray(v.claims)) errors.push('claims آرایه نیست');
  for (const c of Array.isArray(v.claims) ? v.claims : []) {
    const sources = Array.isArray(c?.sources) ? c.sources : [];
    let status = sources.length ? 'source-exists' : 'no-source';
    for (const s of sources) {
      if (!Object.hasOwn(files, s?.path)) status = 'unknown-path';
      else if (s.line != null && !(Number.isInteger(s.line) && s.line >= 1 && s.line <= Math.max(files[s.path], 1))) status = 'bad-line';
      if (status !== 'source-exists') break;
    }
    if (status !== 'source-exists') warnings.push(`ادعا بدون منبع قابل‌بررسی (${status}): ${String(c?.text).slice(0, 80)}`);
    out.checked_claims.push({ text: String(c?.text ?? ''), sources, status });
  }
  for (const p of Array.isArray(v.proposals) ? v.proposals : []) {
    const paths = new Set(Array.isArray(p?.files) ? p.files.map(String) : []);
    for (const m of String(p?.patch ?? '').matchAll(/^(?:---|\+\+\+) [ab]\/(.+)$/gm)) paths.add(m[1].trim());
    for (const f of paths) {
      if (FORBIDDEN.test(f)) errors.push(`پیشنهاد تغییر فایل ممنوع: ${f}`);
      else if (sensitivity(f)) warnings.push(`فایل حساس در پیشنهاد: ${f} (${sensitivity(f)})`);
    }
  }
  out.ok = errors.length === 0;
  out.risk = errors.length ? 'high' : warnings.length ? 'medium' : 'low';
  return out;
}
// Note: "source-exists" only means the cited file/line exists. It does not prove the claim is true.
