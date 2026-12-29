import functools, http.server, pathlib, threading, pytest
from elsewhere import jsonld, importer as IM, services as S, models as M, security
from tests.test_pipeline import load
SYN = pathlib.Path(__file__).parent / "synthetic"

@pytest.fixture(scope="module")
def site():
    (SYN / "robots.txt").write_text("User-agent: *\nDisallow: /private/\n")
    import datetime as _dt, re as _re   # a dated copy keeps the freshness gate meaningful whatever today's date is
    (SYN / "job_fresh.html").write_text(_re.sub(r'"datePosted":"[^"]+"', f'"datePosted":"{_dt.date.today().isoformat()}"', (SYN / "job.html").read_text()))
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(SYN)); h.log_message = lambda *a, **k: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), h); threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_port}"; srv.shutdown(); (SYN / "robots.txt").unlink(); (SYN / "job_fresh.html").unlink()

def test_parse_jobposting_jsonld():
    j = jsonld.parse_jobposting((SYN / "job.html").read_text(), "https://x.test/j")[0]
    assert j.title == "Graduate Data Analyst" and j.country == "Germany" and j.external_id == "REQ-42" and j.posted_at and "45000" in j.salary_text and "Visa sponsorship" in j.description

def test_fetch_respects_ssrf_and_robots(site):
    with pytest.raises(security.UnsafeURL): jsonld.fetch_jobposting(site + "/job.html")                 # loopback blocked by default
    assert jsonld.fetch_jobposting(site + "/job.html", allow_local=True)[0].title == "Graduate Data Analyst"
    with pytest.raises(PermissionError): jsonld.fetch_jobposting(site + "/private/job.html", allow_local=True)

def test_import_custom_page_end_to_end(s, site):
    cand = S.seed_candidate(s); r = IM.import_url(s, cand, site + "/job_fresh.html", allow_local=True)
    assert r["ok"] and r["source"] == "employer_site" and r["visa"] == "visa_sponsorship_confirmed" and r["company"] == "Synthetic GmbH" and r["eligible"] is True
    r2 = IM.import_url(s, cand, site + "/job_fresh.html", allow_local=True); assert r2["job_id"] == r["job_id"] and s.query(M.Job).count() == 1     # idempotent

def test_restricted_board_never_fetched_only_user_page_data(s, monkeypatch):
    called = []; monkeypatch.setattr(jsonld.httpx, "get", lambda *a, **k: called.append(a) or (_ for _ in ()).throw(AssertionError("must not fetch")))
    cand = S.seed_candidate(s)
    r = IM.import_url(s, cand, "https://www.linkedin.com/jobs/view/123", None); assert not r["ok"] and not called
    r = IM.import_url(s, cand, "https://www.linkedin.com/jobs/view/123", {"title": "Graduate Analyst", "company": "Acme", "description": "We offer visa sponsorship."})
    assert r["ok"] and r["source"] == "restricted_board" and any("restricted job board" in n for n in r["notes"]) and not called

def test_import_supported_ats_url_scans_board(s):
    cand = S.seed_candidate(s); fx = load("greenhouse_stripe.json"); jid = fx["jobs"][0]["id"]
    r = IM.import_url(s, cand, f"https://boards.greenhouse.io/stripe/jobs/{jid}", fetch=lambda u: fx)
    assert r["ok"] and r["source"] == "supported_ats" and r["title"] == fx["jobs"][0]["title"].strip()

def test_duplicate_across_sources(s):
    cand = S.seed_candidate(s); page = {"title": "Graduate Analyst", "company": "Acme", "description": "x", "location": "Berlin, Germany"}
    a = IM.import_url(s, cand, "https://www.linkedin.com/jobs/view/1", page); b = IM.import_url(s, cand, "https://www.indeed.com/viewjob?jk=2", page)
    assert b["status"] == "duplicate" and any("duplicate" in n for n in b["notes"])

def test_import_api_needs_auth(s, client):
    from fastapi.testclient import TestClient
    assert TestClient(client.app).post("/api/import-url", json={"url": "https://x.test"}).status_code == 401
    assert client.post("/api/import-url", json={"url": "https://www.linkedin.com/jobs/view/9", "page": {"title": "Graduate Analyst", "company": "Acme", "description": "d"}}).json()["ok"]

def test_page_supplied_location_infers_country(s):
    from elsewhere import models as M
    cand = S.seed_candidate(s)
    r = IM.import_url(s, cand, "https://www.linkedin.com/jobs/view/777", {"title": "Graduate Analyst", "company": "Acme", "description": "x", "location": "Berlin, Germany"})
    assert s.get(M.Job, r["job_id"]).country == "Germany"
