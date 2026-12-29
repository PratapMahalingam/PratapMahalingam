"""End-to-end UI test: real Next.js production server + real FastAPI backend + real Chromium. Skipped if web/.next is not built."""
import os, pathlib, socket, subprocess, sys, time, json, pytest, httpx
ROOT = pathlib.Path(__file__).resolve().parents[2]; WEB = ROOT / "web"
pytestmark = pytest.mark.skipif(not (WEB / ".next").exists(), reason="run `npx next build` in web/ first")

def free():
    with socket.socket() as s: s.bind(("127.0.0.1", 0)); return s.getsockname()[1]
def wait(url):
    for _ in range(100):
        try: httpx.get(url, timeout=1); return
        except Exception: time.sleep(0.3)
    raise RuntimeError(url)

@pytest.fixture(scope="module")
def stack(tmp_path_factory):
    d = tmp_path_factory.mktemp("e2e"); bp, wp = 8000, 3000      # next.config rewrites bake BACKEND_URL at BUILD time (default 127.0.0.1:8000); CORS allowlist trusts :3000
    for port in (3000, 8000):
        try: httpx.get(f"http://127.0.0.1:{port}", timeout=1); pytest.skip(f"port {port} busy")
        except httpx.HTTPError: pass
    api = subprocess.Popen([sys.executable, "-m", "uvicorn", "elsewhere.api:app", "--port", str(bp), "--log-level", "error"], env={**os.environ, "DATABASE_URL": f"sqlite:///{d}/e.db"}, cwd=d.parent)
    web = subprocess.Popen(["npx", "next", "start", "-p", str(wp)], cwd=WEB, env={**os.environ, "BACKEND_URL": f"http://127.0.0.1:{bp}"}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    wait(f"http://127.0.0.1:{bp}/api/health"); wait(f"http://127.0.0.1:{wp}/login")
    yield f"http://127.0.0.1:{wp}", f"http://127.0.0.1:{bp}", d
    import signal
    os.killpg(web.pid, signal.SIGTERM); api.terminate()      # kill the whole npx->next-server group, else :3000 stays busy and the next run skips
    for p in (web, api): p.wait(10)

def test_full_ui_flow(stack, tmp_path):
    from playwright.sync_api import sync_playwright
    from tests.cv_fixture import SYNTHETIC_CV
    base, bapi, d = stack; cv = tmp_path / "cv.txt"; cv.write_text(SYNTHETIC_CV)
    shots = pathlib.Path(os.environ.get("E2E_SHOTS", tmp_path)); shots.mkdir(exist_ok=True)
    exe = os.environ.get("ELSEWHERE_CHROMIUM_PATH")
    with sync_playwright() as pw:
        b = pw.chromium.launch(**({"executable_path": exe} if exe else {}), args=["--no-sandbox"]); pg = b.new_page()
        pg.goto(base + "/"); pg.wait_for_url("**/login")                         # unauthenticated -> login
        pg.click("text=First-time setup"); pg.fill("input[type=email]", "owner@example.test"); pg.fill("input[type=password]", "correct horse battery"); pg.click("button[type=submit]")
        pg.wait_for_url(base + "/"); assert "Overview" in pg.inner_text("h1")
        # seed one vacancy through the real import endpoint (page data supplied, as the extension does)
        tok = httpx.post(bapi + "/api/auth/login", json={"email": "owner@example.test", "password": "correct horse battery"}).cookies.get("els_session")
        r = httpx.post(bapi + "/api/import-url", cookies={"els_session": tok}, headers={"X-Requested-With": "elsewhere"},
                       json={"url": "https://www.linkedin.com/jobs/view/42", "page": {"title": "Graduate Data Analyst", "company": "Synthetic GmbH", "description": "Visa sponsorship is available. Relocation assistance is provided.", "location": "Berlin, Germany"}}); assert r.json()["ok"], r.text
        pg.goto(base + "/jobs?all=1"); assert "Graduate Data Analyst" in pg.inner_text("main")
        pg.click("summary:has-text('Tailor documents')"); pg.click("button:has-text('Generate')")
        pg.wait_for_selector("p.bad[role=alert]"); assert "confirm" in pg.inner_text("p.bad[role=alert]").lower()      # refused: no confirmed CV yet
        pg.goto(base + "/profile"); pg.set_input_files("input[type=file]", str(cv)); pg.wait_for_selector("text=Review what was extracted")
        assert "Example University" in pg.inner_text("main")      # extracted education is shown for review
        pg.click("button:has-text('confirm')"); pg.wait_for_selector("span.tag.ok:text-is('confirmed')")
        pg.goto(base + "/jobs?all=1"); pg.wait_for_load_state("networkidle"); pg.click("summary:has-text('Tailor documents')"); pg.click("button:has-text('Generate')"); pg.locator("h4:has-text('Cover letter'), p.bad[role=alert]").first.wait_for(timeout=15000); assert pg.locator("p.bad[role=alert]").count() == 0, pg.inner_text("p.bad[role=alert]")
        pg.goto(base + "/costs"); assert "Cost Dashboard" in pg.inner_text("h1")
        pg.goto(base + "/assistant"); pg.fill("input", "How many jobs are stored?"); pg.click("button:has-text('Ask')"); pg.wait_for_selector("pre", timeout=10000)
        m = pg.request.get(base + "/manifest.webmanifest").json(); assert m["display"] == "standalone" and len(m["icons"]) == 2
        assert pg.request.get(base + "/icon-512.png").status == 200 and pg.request.get(base + "/sw.js").status == 200
        pg.goto(base + "/"); pg.wait_for_timeout(1500)
        assert pg.evaluate("navigator.serviceWorker.getRegistration().then(r => !!r)")      # PWA service worker registered
        pg.screenshot(path=str(shots / "desktop-overview.png"))
        mb = b.new_context(viewport={"width": 390, "height": 800}, storage_state=pg.context.storage_state()).new_page()
        mb.goto(base + "/jobs?all=1"); assert mb.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), "horizontal overflow on mobile"
        mb.screenshot(path=str(shots / "mobile-jobs.png"))
        # signed out -> protected
        c2 = b.new_context().new_page(); c2.goto(base + "/applications"); c2.wait_for_url("**/login")
        b.close()
