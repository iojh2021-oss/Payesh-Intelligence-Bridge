const $ = id => document.getElementById(id);
const FIELDS = ['input', 'send', 'response', 'busy', 'error'];
let target = null, record = null, sending = false;
const say = t => { $('status').textContent = t; };
const selectors = () => Object.fromEntries(FIELDS.map(f => [f, $(f).value.trim()]));

async function run(func, args = []) {
  const tab = await chrome.tabs.get(target.id);
  if (!tab.url || new URL(tab.url).origin !== target.origin) throw new Error('تب به سایت دیگری رفته است؛ دوباره متصل شوید');
  await chrome.scripting.executeScript({ target: { tabId: target.id }, files: ['driver.js'] });
  const [r] = await chrome.scripting.executeScript({ target: { tabId: target.id }, func, args });
  return r.result;
}

$('connect').onclick = async () => {
  if (!$('consent').checked) return say('ابتدا تأیید شرایط سایت لازم است. اگر مجاز نیست، از حالت دستی داشبورد استفاده کنید.');
  // Permission is requested for the one site the user names, never for all sites.
  let origin;
  try { origin = new URL($('site').value.trim()).origin; } catch { return say('آدرس سایت چت را وارد کنید (https://…)'); }
  if (!origin.startsWith('https://')) return say('فقط https.');
  if (!await chrome.permissions.request({ origins: [origin + '/*'] })) return say('مجوز داده نشد.');
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url || new URL(tab.url).origin !== origin) return say('تب فعال باید همان سایت باشد.');
  target = { id: tab.id, origin: new URL(tab.url).origin };
  $('tab').textContent = 'متصل: ' + target.origin;
  const saved = (await chrome.storage.local.get(target.origin))[target.origin];
  if (saved) for (const f of FIELDS) $(f).value = saved[f] || '';
};
$('health').onclick = async () => {
  if (!target) return say('متصل نیست.');
  try {
    const r = await run(s => globalThis.PIBDriver.health(s), [selectors()]);
    if (r.ok) await chrome.storage.local.set({ [target.origin]: selectors() });
    say(r.ok ? 'سالم ✓' : 'متوقف: ' + r.reason);
  } catch (e) { say(e.message); }
};
$('go').onclick = async () => {
  if (sending) return;
  const prompt = $('prompt').value;
  if (!target || !$('consent').checked || !prompt.trim()) return say('اتصال، تأیید و متن پیام لازم است.');
  if (!confirm(`ارسال ${prompt.length} نویسه به ${target.origin}؟`)) return;
  sending = true; $('go').disabled = true; $('export').disabled = true; say('در حال ارسال…');
  const sent_at = new Date().toISOString();
  try {
    const r = await run((s, t) => globalThis.PIBDriver.send(s, t), [selectors(), prompt]);
    $('answer').value = r.text || r.partial || '';
    record = { task_id: $('task').value.trim() || null, site: target.origin, sent_at, received_at: new Date().toISOString(), prompt, raw_response: r.text || r.partial || '', extraction_status: r.status, reason: r.reason || null };
    $('export').disabled = false;
    say(r.status === 'ok' ? 'دریافت شد. اعتبارسنجی را در داشبورد انجام دهید.' : 'متوقف: ' + r.reason + ' — لطفاً خودتان صفحه را بررسی کنید.');
  } catch (e) { say('متوقف: ' + e.message); }
  finally { sending = false; $('go').disabled = false; }
};
$('stop').onclick = async () => { try { if (target) await run(() => globalThis.PIBDriver.cancel()); say('توقف درخواست شد.'); } catch (e) { say(e.message); } };
$('export').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' }));
  a.download = `pib-exchange-${record.task_id || 'manual'}.json`;
  a.click();
};
