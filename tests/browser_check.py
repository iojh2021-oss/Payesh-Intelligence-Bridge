"""Optional browser test (needs Python Playwright): driver.js against a fake chat page, and a dashboard smoke test.
usage: python3 tests/browser_check.py   (run after `node src/cli.mjs analyze`)"""
import pathlib, subprocess, time, sys
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
PAGE = """<textarea id=i></textarea><button id=s>send</button><div id=log></div><script>
s.onclick=()=>{const m=window.mode||'ok';if(m==='captcha'){document.body.insertAdjacentHTML('beforeend','<div class="g-recaptcha">c</div>');return}
if(m==='silent')return;const d=document.createElement('div');d.className='r';log.append(d);let n=0;const t=setInterval(()=>{d.textContent+='part'+(n++)+' ';if(n===4)clearInterval(t)},100)}</script>"""
SEL = dict(input="#i", send="#s", response=".r", busy="", error="")
CALL = "([s,o]) => PIBDriver.send(s, 'hi', o)"
FAST = dict(timeoutMs=2500, stableMs=500, pollMs=50)

with sync_playwright() as p:
    b = p.chromium.launch()

    def chat(mode, host="chat.test"):
        pg = b.new_page()
        pg.route("**/*", lambda r: r.fulfill(body=PAGE, content_type="text/html"))
        pg.goto(f"https://{host}/")
        pg.evaluate("m => window.mode = m", mode)
        pg.add_script_tag(content=(ROOT / "extension/driver.js").read_text(encoding="utf-8"))
        return pg

    def run(mode, sel=SEL, host="chat.test"):
        return chat(mode, host).evaluate(CALL, [sel, FAST])

    r = run("ok"); assert r["status"] == "ok" and r["text"] == "part0 part1 part2 part3", r
    r = run("captcha"); assert r["reason"] == "captcha", r
    r = run("silent"); assert "empty response" in r["reason"], r
    r = run("ok", dict(SEL, send="#gone")); assert r["reason"].startswith("ui-changed"), r
    r = run("ok", host="claude.ai"); assert r["reason"] == "site-forbids-automation", r
    pg = chat("ok"); pg.fill("#i", "my draft"); r = pg.evaluate(CALL, [SEL, FAST]); assert "draft" in r["reason"], r
    pg = chat("silent"); pg.evaluate("setTimeout(() => PIBDriver.cancel(), 700)"); r = pg.evaluate(CALL, [SEL, FAST]); assert "cancelled" in r["reason"], r
    print("driver: 7 scenarios passed")

    srv = subprocess.Popen(["node", str(ROOT / "src/cli.mjs"), "serve", "--port", "8799"], stdout=subprocess.PIPE)
    try:
        srv.stdout.readline()
        errors = []
        pg = b.new_page(viewport=dict(width=390, height=844))
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: m.type == "error" and errors.append(m.text))
        pg.goto("http://127.0.0.1:8799/")
        pg.wait_for_selector("#view section")
        tabs = pg.locator("#nav button").all_inner_texts()
        for t in tabs:
            pg.get_by_role("button", name=t, exact=True).click()
            pg.wait_for_selector("#view section")
        pg.get_by_role("button", name="گفت‌وگو با AI", exact=True).click()
        pg.get_by_role("button", name="ساخت", exact=True).click()
        pg.wait_for_selector("#view pre")
        task = pg.locator("#view pre").first.inner_text().split("task_id: ")[1].split("\n")[0]
        pg.fill("textarea", '```json\n{"task_id":"%s","summary":"s","claims":[{"text":"c","sources":[{"path":"manifest.json"}]}]}\n```' % task)
        pg.get_by_role("button", name="اعتبارسنجی و ذخیره").click()
        pg.wait_for_selector("#view p.ok")
        pg.get_by_role("button", name="وضعیت کلی", exact=True).click()
        pg.wait_for_selector("#view section")
        pg.screenshot(path=sys.argv[1] if len(sys.argv) > 1 else str(ROOT / ".cache/dashboard.png"))
        assert not errors, errors
        print(f"dashboard: {len(tabs)} views + prompt/validate flow passed, no console errors")
    finally:
        srv.terminate()
    b.close()
