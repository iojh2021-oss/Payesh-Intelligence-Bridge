// Injected into the chosen tab. Plain script; exposes globalThis.PIBDriver. Never reads cookies or storage.
(() => {
  if (globalThis.PIBDriver) return;
  // Sites whose consumer terms forbid automated access/extraction: manual mode only.
  const BLOCKED = /(^|\.)(claude\.ai|chatgpt\.com|chat\.openai\.com)$/i;
  const visible = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const find = sel => [...document.querySelectorAll(sel)].filter(visible);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let cancelled = false;

  function obstacles(sel) {
    if (find('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="challenges.cloudflare"], .g-recaptcha, .h-captcha, .cf-turnstile').length) return 'captcha';
    if (find('input[type="password"]').length) return 'login';
    if (sel.error && find(sel.error).length) return 'site-error';
    return null;
  }
  function health(sel) {
    if (BLOCKED.test(location.hostname)) return { ok: false, reason: 'site-forbids-automation' };
    const o = obstacles(sel);
    if (o) return { ok: false, reason: o };
    for (const k of ['input', 'send', 'response']) if (!sel[k]) return { ok: false, reason: `selector "${k}" is empty` };
    try {
      if (find(sel.input).length !== 1) return { ok: false, reason: `ui-changed: input matched ${find(sel.input).length}` };
      if (find(sel.send).length !== 1) return { ok: false, reason: `ui-changed: send matched ${find(sel.send).length}` };
      document.querySelectorAll(sel.response);
    } catch { return { ok: false, reason: 'invalid selector' }; }
    return { ok: true };
  }
  async function send(sel, text, { timeoutMs = 180000, stableMs = 5000, pollMs = 500 } = {}) {
    cancelled = false;
    const h = health(sel);
    if (!h.ok) return { status: 'stopped', reason: h.reason };
    const input = find(sel.input)[0];
    const existing = input.isContentEditable ? input.textContent : input.value;
    if (existing?.trim()) return { status: 'stopped', reason: 'input is not empty; not overwriting your draft' };
    const before = document.querySelectorAll(sel.response).length;
    input.focus();
    if (input.isContentEditable) document.execCommand('insertText', false, text);
    else {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await sleep(300);
    const button = find(sel.send)[0];
    if (cancelled) return { status: 'stopped', reason: 'cancelled by user (not sent)' };
    if (!button || button.disabled) return { status: 'stopped', reason: 'ui-changed: send button unavailable' };
    button.click();
    const start = Date.now();
    let last = '', since = Date.now();
    while (Date.now() - start < timeoutMs) {
      await sleep(pollMs);
      if (cancelled) return { status: 'stopped', reason: 'cancelled by user', partial: last };
      const o = obstacles(sel);
      if (o) return { status: 'stopped', reason: o, partial: last };
      const all = document.querySelectorAll(sel.response);
      const now = all.length > before ? all[all.length - 1].innerText.trim() : '';
      if (now !== last) { last = now; since = Date.now(); continue; }
      const busy = sel.busy && find(sel.busy).length;
      if (last && !busy && Date.now() - since >= stableMs) return { status: 'ok', text: last };
    }
    return { status: 'stopped', reason: last ? 'timeout: response may be incomplete' : 'timeout: empty response', partial: last };
  }
  globalThis.PIBDriver = { health, send, cancel: () => { cancelled = true; } };
})();
