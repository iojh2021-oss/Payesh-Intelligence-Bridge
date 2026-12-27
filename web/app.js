import { buildPrompt, TASKS } from './lib/prompts.js';
import { validateResponse } from './lib/response.js';
import { makeRecord, mergeRecords, encrypt, decrypt, sha256hex } from './lib/memory.js';
import { FORBIDDEN, sensitivity, redact } from './lib/common.js';

// All dynamic content goes through textContent: repository text and AI answers are untrusted.
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : v !== false && v != null && e.setAttribute(k, v === true ? '' : v);
  e.append(...kids.flat().filter(x => x != null && x !== false).map(x => x instanceof Node ? x : String(x)));
  return e;
}
const card = (title, ...kids) => h('section', { class: 'card' }, h('h2', {}, title), ...kids);
const table = (head, rows) => rows.length ? h('table', {}, h('tr', {}, head.map(x => h('th', {}, x))), rows.map(r => h('tr', {}, r.map(c => h('td', {}, c ?? '—'))))) : h('p', {}, 'داده‌ای نیست.');
const list = a => a?.length ? h('ul', {}, a.map(x => h('li', {}, x))) : h('p', {}, 'موردی نیست.');
const ltr = x => h('span', { class: 'ltr' }, x);
function download(name, text, type = 'application/json') {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const pick = accept => new Promise(res => { const i = h('input', { type: 'file', accept }); i.onchange = async () => res(await i.files[0].text()); i.click(); });
async function copy(text, btn) {
  try { await navigator.clipboard.writeText(text); btn.textContent = 'کپی شد ✓'; }
  catch { btn.textContent = 'کپی نشد؛ متن را دستی انتخاب کنید'; }
}

// ---------- IndexedDB
const idb = new Promise((res, rej) => {
  const r = indexedDB.open('pib', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('memory', { keyPath: 'id' }); r.result.createObjectStore('tasks', { keyPath: 'taskId' }); r.result.createObjectStore('audit', { keyPath: 'seq', autoIncrement: true }); };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const req = async (store, mode, fn) => { const db = await idb; return new Promise((res, rej) => { const t = db.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = () => res(q.result); t.onerror = () => rej(t.error); }); };
const all = s => req(s, 'readonly', o => o.getAll());
const put = (s, v) => req(s, 'readwrite', o => o.put(v));
async function log(event, detail) {
  const prev = (await all('audit')).at(-1)?.hash || '0'.repeat(64), at = new Date().toISOString();
  await put('audit', { at, event, detail, prev, hash: await sha256hex(prev + JSON.stringify([at, event, detail])) });
}
async function remember(fields) {
  const r = await makeRecord(fields);
  const { records } = mergeRecords(await all('memory'), [r]);
  for (const x of records) if (x.id === r.id) await put('memory', x);
}

// ---------- data
const D = {};
async function loadData() {
  for (const n of ['snapshot', 'database', 'model', 'code', 'changes', 'knowledge', 'memory']) {
    try { const r = await fetch(`data/${n}.json`, { cache: 'no-store' }); D[n] = r.ok ? await r.json() : null; } catch { D[n] = null; }
  }
  if (D.memory) for (const r of mergeRecords(await all('memory'), D.memory).records) await put('memory', r);
}
const need = () => D.snapshot ? null : card('داده‌ای نیست', h('p', {}, 'هنوز تحلیلی منتشر نشده. ابتدا «node src/cli.mjs analyze» و سپس «serve» را اجرا کنید، یا workflow همگام‌سازی را اجرا کنید.'));

// ---------- views
const views = {
  'وضعیت کلی'() {
    const s = D.snapshot, age = Math.round((Date.now() - Date.parse(s?.taken_at)) / 36e5);
    return need() || [card('وضعیت', h('p', {}, 'آخرین تحلیل: ', ltr(s.taken_at), ` (${age} ساعت پیش)`), age > 24 && h('p', { class: 'attention' }, 'داده قدیمی است.')),
      card('موارد توقف', list(s.halt)), card('نیازمند توجه', list(s.attention))];
  },
  'مخزن'() {
    if (need()) return need();
    const { snapshot: s, changes: c, code } = D;
    return [card('شاخه‌ها', table(['شاخه', 'commit', 'تاریخ', 'پیام'], [s.main, s.db, s.model].filter(Boolean).map(x => [x.branch, ltr(x.sha.slice(0, 12)), ltr(x.date), x.subject]))),
      card('تغییرات از تحلیل قبلی', c.from ? table(['', 'فایل', 'حساسیت'], c.files.map(f => [f.status, ltr(f.path), f.sensitive])) : h('p', {}, 'اولین تحلیل.')),
      card('workflowها', table(['فایل', 'write', 'continue-on-error (خط)', 'action بدون SHA', 'نام secretها'], code.workflows.map(w => [ltr(w.path), w.write_permissions.map(p => p.scope).join(', '), w.continue_on_error.join(', '), w.unpinned_actions.length, ltr(w.secrets.map(x => x.name).join(' '))]))),
      card('فایل‌ها بر اساس حوزه', table(['حوزه', 'فایل', 'خط'], code.files.map(f => [f.area, ltr(f.path), f.lines])))];
  },
  'دیتابیس'() {
    const d = D.database;
    if (need() || !d) return need() || card('دیتابیس', h('p', {}, 'در دسترس نیست.'));
    return [card(`نسخهٔ ${d.version}`, table(['فیلد', 'مقدار'], [['زمان تولید', ltr(d.generated)], ['اندازه', d.size], ['SHA-256', ltr(d.sha256)], ['checksum', ltr(JSON.stringify(d.checksum))], ['ECDSA', d.signatures.ecdsa?.status], ['ML-DSA-65', d.signatures.mldsa65?.status]]), h('p', {}, 'امضاها توسط pipeline با OpenSSL بررسی شده‌اند، نه در مرورگر و نه توسط AI.')),
      card('رکوردها', table(['دسته', 'تعداد', 'افزوده', 'حذف'], Object.entries(d.counts).map(([k, v]) => [k, v, d.previous?.diff[k]?.added, d.previous?.diff[k]?.removed]))),
      card('منابع', table(['منبع', 'وضعیت', 'تعداد'], d.sources.map(x => [x.name, x.status, x.count]))),
      card('asset داخل main', d.bundled_asset ? h('p', {}, `نسخهٔ ${d.bundled_asset.version}، ${d.bundled_asset.same_as_live ? 'یکسان با' : 'متفاوت از'} دیتابیس live. محتوای APK منتشرشده بررسی نشده است.`) : h('p', {}, 'نامعلوم'))];
  },
  async 'گفت‌وگو با AI'() {
    if (need()) return need();
    const task = h('select', {}, Object.entries(TASKS).map(([k, v]) => h('option', { value: k }, v)));
    const question = h('input', { placeholder: 'پرسش دلخواه (اختیاری)' });
    const out = h('div');
    const tasks = (await all('tasks')).reverse();
    const current = h('select', {}, tasks.map(t => h('option', { value: t.taskId }, `${t.taskId} — ${t.status}`)));
    const show = async () => {
      const t = tasks.find(x => x.taskId === current.value);
      out.replaceChildren(...(t ? t.parts.map((p, i) => { const b = h('button', {}, `کپی پیام ${i + 1} از ${t.parts.length}`); b.onclick = () => copy(p, b); return h('div', {}, b, h('pre', {}, p)); }) : []));
    };
    current.onchange = show; await show();
    const answer = h('textarea', { placeholder: 'پاسخ AI را اینجا بچسبانید' }), site = h('input', { placeholder: 'نام سایت/مدل' }), result = h('div');
    return [card('۱. ساخت پیام', h('div', { class: 'row' }, task, question, h('button', { class: 'primary', onclick: async () => {
        const p = buildPrompt(D.knowledge, task.value, { question: question.value });
        await put('tasks', { ...p, status: 'pending', created_at: new Date().toISOString() }); await log('task-created', { task_id: p.taskId }); render();
      } }, 'ساخت'))),
      card('۲. ارسال (دستی)', h('p', {}, 'پیام‌ها را به ترتیب کپی و در سایت چت بچسبانید. PIB به حساب یا صفحهٔ چت شما دسترسی ندارد.'), tasks.length ? current : h('p', {}, 'وظیفه‌ای نیست.'), out),
      card('۳. اعتبارسنجی پاسخ', answer, h('div', { class: 'row' }, site,
        h('button', { onclick: async () => { const rec = JSON.parse(await pick('.json')); answer.value = String(rec.raw_response ?? ''); site.value = String(rec.site ?? ''); if (rec.task_id && tasks.some(t => t.taskId === rec.task_id)) { current.value = rec.task_id; show(); } } }, 'وارد کردن خروجی افزونه'),
        h('button', { class: 'primary', onclick: async () => {
          const t = tasks.find(x => x.taskId === current.value);
          if (!t) return result.replaceChildren('ابتدا وظیفه بسازید.');
          const v = validateResponse(answer.value, { taskId: t.taskId, files: D.knowledge.files });
          result.replaceChildren(h('p', { class: v.ok ? 'ok' : 'halt' }, v.ok ? `قالب پذیرفته شد، ریسک: ${v.risk}. این به معنی درست بودن ادعاها نیست.` : 'رد شد'), list([...v.errors, ...v.warnings]),
            h('p', {}, v.parsed?.summary ?? ''), table(['ادعا', 'وضعیت منبع'], v.checked_claims.map(c => [c.text, c.status])));
          await remember({ kind: 'ai-exchange', source: site.value || 'manual', task_id: t.taskId, commit_sha: D.knowledge.main_sha, db_version: D.knowledge.db_version, confidence: 'unverified', status: v.ok ? 'validated-format' : 'rejected',
            data: { site: site.value, sent: t.parts, raw: redact(answer.value).text, errors: v.errors, warnings: v.warnings } });
          await put('tasks', { ...t, status: v.ok ? 'answered' : 'rejected' }); await log('response-validated', { task_id: t.taskId, ok: v.ok });
        } }, 'اعتبارسنجی و ذخیره')), result)];
  },
  'دانش'() {
    if (need()) return need();
    const q = h('input', { placeholder: 'جست‌وجو…' }), box = h('div');
    const draw = () => box.replaceChildren(table(['#', 'واقعیت', 'منبع', 'اطمینان'], D.knowledge.facts.filter(f => (f.text + f.source.path + f.area).toLowerCase().includes(q.value.toLowerCase())).map(f => [f.id, ltr(f.text), ltr(`${f.source.path}${f.source.line ? ':' + f.source.line : ''} @${f.source.branch}`), f.confidence])));
    q.oninput = draw; draw();
    return card('پایگاه دانش', q, box);
  },
  async 'حافظه'() {
    const recs = (await all('memory')).sort((a, b) => b.created_at.localeCompare(a.created_at));
    const pass = h('input', { type: 'password', placeholder: 'گذرواژهٔ رمزگذاری (اختیاری)', autocomplete: 'new-password' });
    const msg = h('p');
    const note = h('input', { placeholder: 'متن تصمیم / باگ / پیشنهاد رد شده' }), kind = h('select', {}, ['decision', 'rejected', 'bug', 'link'].map(k => h('option', {}, k)));
    return [card('افزودن', h('div', { class: 'row' }, kind, note, h('button', { onclick: async () => { if (!note.value.trim()) return; await remember({ kind: kind.value, source: 'user', commit_sha: D.snapshot?.main.sha, db_version: D.database?.version, confidence: 'user', data: { text: redact(note.value).text } }); render(); } }, 'ثبت'))),
      card('خروجی / ورودی', h('div', { class: 'row' }, pass, h('button', { onclick: async () => download('pib-memory.json', JSON.stringify(pass.value ? await encrypt(recs, pass.value) : recs, null, 2)) }, 'Export'),
        h('button', { onclick: async () => { try { let x = JSON.parse(await pick('.json')); if (x.pib_encrypted) x = await decrypt(x, pass.value); const m = mergeRecords(await all('memory'), x); for (const r of m.records) await put('memory', r); msg.textContent = `${m.added} رکورد افزوده، ${m.rejected} رد شد`; await log('memory-import', { added: m.added }); } catch { msg.textContent = 'ورود ناموفق (فایل یا گذرواژه نادرست)'; } } }, 'Import')), msg),
      card(`رکوردها (${recs.length})`, table(['زمان', 'نوع', 'وضعیت', 'منبع', 'داده'], recs.map(r => [ltr(r.created_at), r.kind, r.status, r.source, h('details', {}, h('summary', {}, 'نمایش'), h('pre', {}, JSON.stringify(r, null, 2)))])))];
  },
  'گزارش‌ها'() {
    if (need()) return need();
    const btn = (n, label) => h('button', { onclick: async () => download(n, await (await fetch('data/' + n)).text(), 'text/plain') }, label);
    return card('دانلود', h('div', { class: 'row' }, btn('report.md', 'report.md'), ['snapshot', 'database', 'code', 'changes', 'knowledge'].map(n => btn(n + '.json', n + '.json'))));
  },
  'تأیید تغییرات'() {
    const box = h('div');
    const open = async () => {
      let p; try { p = JSON.parse(await pick('.json')); } catch { return box.replaceChildren('JSON نامعتبر'); }
      const patch = String(p.patch ?? ''), files = [...new Set([...patch.matchAll(/^(?:---|\+\+\+) [ab]\/(.+)$/gm), ...patch.matchAll(/^diff --git a\/(.+?) b\/(.+)$/gm)].flatMap(m => m.slice(1)).map(s => s.trim()))];
      const forbidden = files.filter(f => FORBIDDEN.test(f)), sensitive = files.filter(sensitivity);
      const boxes = sensitive.map(f => h('input', { type: 'checkbox', value: f }));
      const who = h('input', { placeholder: 'نام تأییدکننده' }), msg = h('p', { class: 'halt' });
      const decide = async decision => {
        if (decision === 'approved' && (forbidden.length || !who.value.trim() || boxes.some(b => !b.checked))) return msg.textContent = 'نام لازم است، همهٔ فایل‌های حساس باید تیک بخورند و فایل ممنوع نباید باشد.';
        const a = { decision, proposal_id: p.id, patch_sha256: await sha256hex(patch), base_sha: p.base_sha, approved_by: who.value.trim(), approved_at: new Date().toISOString(), acknowledged_sensitive: boxes.filter(b => b.checked).map(b => b.value) };
        await remember({ kind: decision === 'approved' ? 'decision' : 'rejected', source: 'user', task_id: p.task_id ?? null, commit_sha: p.base_sha ?? null, confidence: 'user', status: decision, data: a });
        await log('proposal-' + decision, { id: p.id }); download(`${decision === 'approved' ? 'approval' : 'rejection'}-${p.id}.json`, JSON.stringify(a, null, 2)); msg.textContent = 'ثبت شد.';
      };
      box.replaceChildren(card(String(p.title ?? p.id), h('p', {}, 'ریسک اعلامی: ', String(p.risk ?? 'نامعلوم')), forbidden.length ? h('p', { class: 'halt' }, 'فایل ممنوع: ' + forbidden.join(', ')) : null,
        sensitive.length ? h('div', {}, h('p', { class: 'attention' }, 'فایل‌های حساس (تک‌تک تأیید کنید):'), sensitive.map((f, i) => h('label', { class: 'row' }, boxes[i], ltr(`${f} — ${sensitivity(f)}`)))) : null,
        h('pre', {}, patch), h('div', { class: 'row' }, who, h('button', { class: 'primary', onclick: () => decide('approved') }, 'تأیید'), h('button', { onclick: () => decide('rejected') }, 'رد')), msg));
    };
    return [card('صف تأیید', h('p', {}, 'تأیید در اینجا چیزی را تغییر نمی‌دهد؛ فقط فایل approval می‌سازد که باید در ترمینال دوباره تأیید شود.'), h('button', { onclick: open }, 'باز کردن proposal.json')), box];
  },
  async 'نتایج تست'() {
    const recs = (await all('memory')).filter(r => r.kind === 'test-result');
    return card('نتایج تست پیشنهادها', h('button', { onclick: async () => { const x = JSON.parse(await pick('.json')); await remember({ kind: 'test-result', source: 'cli', commit_sha: x.base_sha, confidence: 'reported', status: x.tests?.length && x.tests.every(t => t.result === 'passed') ? 'passed' : 'not-passed', data: { id: x.id, commit: x.commit, tests: x.tests ?? [] } }); render(); } }, 'وارد کردن state/proposals/*.json'),
      table(['پیشنهاد', 'وضعیت', 'جزئیات'], recs.map(r => [r.data.id, r.status, ltr(r.data.tests.map(t => `${t.name}: ${t.result}`).join('; ') || 'اجرا نشده')])));
  },
  async 'گزارش ممیزی'() { return card('رویدادهای این مرورگر', table(['زمان', 'رویداد', 'جزئیات'], (await all('audit')).reverse().map(a => [ltr(a.at), a.event, ltr(JSON.stringify(a.detail))]))); },
  'تنظیمات و مجوزها'() {
    return card('مجوزها', list(['داشبورد هیچ توکن، رمز یا کلیدی نمی‌گیرد و ذخیره نمی‌کند.', 'دسترسی به مخزن Payesh فقط خواندنی است.', 'داده‌های حافظه فقط در IndexedDB همین مرورگر است؛ پاک‌کردن داده مرورگر آن را حذف می‌کند، پس Export بگیرید.']),
      h('button', { onclick: async () => { if (!confirm('همهٔ داده‌های محلی PIB پاک شود؟')) return; for (const s of ['memory', 'tasks', 'audit']) await req(s, 'readwrite', o => o.clear()); render(); } }, 'پاک‌کردن داده محلی'));
  },
};

let active = Object.keys(views)[0];
async function render() {
  document.getElementById('nav').replaceChildren(...Object.keys(views).map(k => h('button', { 'aria-current': k === active ? 'page' : false, onclick: () => { active = k; render(); } }, k)));
  const st = document.getElementById('status');
  st.textContent = D.snapshot?.status ?? 'بدون داده'; st.className = 'badge ' + (D.snapshot?.status ?? '');
  const name = active, content = await views[name]();
  if (name === active) document.getElementById('view').replaceChildren(...[content].flat());
}
await loadData(); await render();
