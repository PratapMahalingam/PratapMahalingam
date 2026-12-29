import datetime as dt
from elsewhere import services as S, insights as IN, models as M

def _job(s, title, desc, status="discovered"):
    c = S.add_company(s, f"Co{title}", "lever", f"co{title}".lower())
    j = M.Job(company_id=c.id, canonical_key=f"lever:{c.board_id}:1", fingerprint=title, content_hash="h", title=title, description=desc, job_url="https://x", status=status)
    s.add(j); s.flush(); return j

def test_funnel_rates_and_stale(s):
    cand = S.seed_candidate(s); now = dt.datetime(2026, 1, 1)
    j1, j2, j3 = _job(s, "A", "x"), _job(s, "B", "x"), _job(s, "C", "x", status="expired")
    for j, st in ((j1, "submitted"), (j2, "rejected")):
        s.add(M.Application(candidate_id=cand.id, job_id=j.id, dedupe_key=f"d{j.id}", state=st, created_at=now, updated_at=now + dt.timedelta(days=6)))
    s.add(M.Application(candidate_id=cand.id, job_id=j3.id, dedupe_key="d3", state="shortlisted")); s.flush()
    f = IN.funnel(s, cand.id)
    assert f["submitted_total"] == 2 and f["responses"] == 1 and f["response_rate"] == 0.5 and f["median_days_to_response"] == 6
    assert [x["title"] for x in f["stale_open_applications"]] == ["C"]

def test_skill_gaps_vocab_only_and_word_boundaries(s):
    cand = S.seed_candidate(s)
    for i in range(3):
        j = _job(s, f"J{i}", "We use Python, Kubernetes and SQL. Experience with Go or Rust a plus. Not a Javascript role." if i else "Python and Kubernetes; java development")
        s.add(M.Match(candidate_id=cand.id, job_id=j.id, eligible=True, score=1.0, detail={}))
    s.add(M.CandidateProfile(candidate_id=cand.id, data={"skills": ["Python", "SQL"]}, raw_text="", confirmed=True)); s.flush()
    g = IN.skill_gaps(s, cand.id, min_jobs=2)
    gaps = {r["skill"] for r in g["gaps"]}; covered = {r["skill"] for r in g["covered"]}
    assert "kubernetes" in gaps and "python" in covered and "sql" in covered
    assert {"go", "rust"} <= gaps
    assert not any(r["skill"] == "java" for r in g["gaps"] + g["covered"])   # "javascript" must not count as "java"; only 1 java mention anyway
    assert g["eligible_jobs"] == 3

def test_insights_endpoint_authenticated_and_blocked_when_anonymous(client):
    r = client.get("/api/insights"); assert r.status_code == 200
    body = r.json(); assert {"funnel", "skills"} <= set(body) and body["funnel"]["submitted_total"] == 0
    from fastapi.testclient import TestClient
    from elsewhere.api import app
    assert TestClient(app).get("/api/insights").status_code == 401
