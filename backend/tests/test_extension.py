import json, os, pathlib, socket, subprocess, sys, time, shutil, pytest, httpx
ROOT = pathlib.Path(__file__).resolve().parents[2]; EXT = ROOT / "extension"

def test_manifest_minimal_permissions():
    m = json.loads((EXT / "manifest.json").read_text())
    assert m["manifest_version"] == 3 and set(m["permissions"]) == {"activeTab", "scripting", "storage"}
    assert all(h.startswith("http://127.0.0.1") or h.startswith("http://localhost") for h in m["host_permissions"]) and "<all_urls>" not in str(m)

def test_detect_js_with_node():
    js = f"const d=require('{EXT}/detect.js');console.log(JSON.stringify([d.detectAts('https://jobs.lever.co/palantir/abc'),d.detectAts('https://acme.wd5.myworkdayjobs.com/en/x'),d.detectAts('https://example.com/careers'),d.isRestricted('https://www.linkedin.com/jobs/view/1')]))"
    out = json.loads(subprocess.check_output(["node", "-e", js]).decode())
    assert out == [{"ats": "lever", "board": "palantir"}, {"ats": "workday", "board": "acme"}, None, True]

@pytest.fixture()
def live_api(tmp_path):
    with socket.socket() as so: so.bind(("127.0.0.1", 0)); port = so.getsockname()[1]
    env = {**os.environ, "DATABASE_URL": f"sqlite:///{tmp_path}/ext.db"}
    p = subprocess.Popen([sys.executable, "-m", "uvicorn", "elsewhere.api:app", "--port", str(port), "--log-level", "error"], env=env)
    for _ in range(60):
        try: httpx.get(f"http://127.0.0.1:{port}/api/health", timeout=1); break
        except Exception: time.sleep(0.2)
    c = httpx.Client(base_url=f"http://127.0.0.1:{port}", headers={"X-Requested-With": "elsewhere"})
    assert c.post("/api/auth/setup", json={"email": "o@example.test", "password": "correct horse battery"}).status_code == 200
    tok = c.post("/api/tokens", json={"name": "ext", "kind": "extension", "scopes": ["read", "write"]}).json()["token"]
    yield f"http://127.0.0.1:{port}", tok; p.terminate(); p.wait(5)

def test_extension_loads_and_checks_a_vacancy(live_api, tmp_path):
    from playwright.sync_api import sync_playwright
    base, tok = live_api; exe = os.environ.get("ELSEWHERE_CHROMIUM_PATH")
    with sync_playwright() as pw:
        ctx = pw.chromium.launch_persistent_context(str(tmp_path / "prof"), headless=True, **({"executable_path": exe} if exe else {}),
              args=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}", "--headless=new", "--no-sandbox"])
        sw = ctx.service_workers[0] if ctx.service_workers else None
        ext_id = None
        for _ in range(30):
            for t in ctx.pages + [] : pass
            ids = {w.url.split("/")[2] for w in ctx.service_workers} | {b.url.split("/")[2] for b in ctx.background_pages if b.url.startswith("chrome-extension")} if hasattr(ctx, "background_pages") else set()
            if ids: ext_id = ids.pop(); break
            time.sleep(0.3)
        if ext_id is None:   # no background worker in this extension: derive id from the extensions page
            pg = ctx.new_page(); pg.goto("chrome://extensions"); pg.wait_for_timeout(500); ext_id = pg.evaluate("() => document.querySelector('extensions-manager')?.shadowRoot?.querySelector('extensions-item-list')?.shadowRoot?.querySelector('extensions-item')?.id")
        assert ext_id, "extension did not load"
        pg = ctx.new_page(); page_json = json.dumps({"title": "Graduate Data Analyst", "company": "Synthetic GmbH", "description": "Visa sponsorship is available. Relocation assistance is provided.", "location": "Berlin, Germany"})
        from urllib.parse import quote
        pg.goto(f"chrome-extension://{ext_id}/popup.html?tabUrl={quote('https://www.linkedin.com/jobs/view/123')}&pageJson={quote(page_json)}")
        pg.fill("#base", base); pg.fill("#token", tok); pg.click("#save"); pg.wait_for_selector("#out p b", timeout=15000)
        txt = pg.inner_text("body"); assert "Restricted job board" in txt and "Graduate Data Analyst" in txt and "visa_sponsorship_confirmed" in txt
        assert "Submit" not in pg.inner_text("#actions") and pg.locator("button:has-text('Submit')").count() == 0     # no submit control exists
        r = httpx.get(base + "/api/overview", headers={"Authorization": f"Bearer {tok}"}); assert r.json()["applications"] == 0
        ctx.close()
