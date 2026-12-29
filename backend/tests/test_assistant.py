import datetime as dt
from elsewhere import assistant as AS, services as S, models as M, policy as P
from tests.test_pipeline import _mk

def seed(s):
    cand = S.seed_candidate(s)
    a = _mk(s, "Visa sponsorship is available. Relocation assistance is provided, including flights and accommodation.", key="a1", country="Germany", title="Graduate Data Analyst", co="Alpha")
    b = _mk(s, "We offer relocation assistance. Aerospace systems.", key="b1", country="United Arab Emirates", title="Graduate Analyst Dubai", co="Beta"); b.location = "Dubai, UAE"
    c = _mk(s, "No sponsorship available.", key="c1", country="Germany", title="Graduate Analyst C", co="Gamma"); S.run_matching(s, cand); s.commit(); return cand, a, b, c

def test_search_returns_only_stored_rows_with_evidence(s):
    cand, a, b, c = seed(s)
    r = AS.handle(s, cand, "Find graduate jobs in Europe with confirmed visa sponsorship")
    ids = [x["job_id"] for x in r["results"]]; assert ids == [a.id] and "search_jobs" in r["tools"] and "sponsorship" in r["results"][0]["evidence"].lower()

def test_dubai_relocation_and_accommodation(s):
    cand, a, b, c = seed(s)
    assert [x["job_id"] for x in AS.handle(s, cand, "Find recently posted jobs in Dubai with relocation support")["results"]] == [b.id]
    assert [x["job_id"] for x in AS.handle(s, cand, "Show jobs where accommodation and flights are provided")["results"]] == [a.id]

def test_unusual_industries(s):
    cand, a, b, c = seed(s)
    assert [x["job_id"] for x in AS.handle(s, cand, "Search aerospace industries that accept international graduates")["results"]] == [b.id]

def test_empty_result_is_reported_not_invented(s):
    cand, *_ = seed(s); r = AS.handle(s, cand, "Find jobs in Australia with visa sponsorship")
    assert r["results"] == [] and r["count"] == 0 and "No stored vacancy" in r["reply"]

def test_prepare_shortlists_only_and_never_submits(s):
    cand, a, b, c = seed(s); r = AS.handle(s, cand, "Prepare applications for my five strongest eligible matches")
    assert len(r["results"]) == 1 and r["results"][0]["job_id"] == a.id          # only the one eligible job exists
    app = s.query(M.Application).one(); assert app.state == "awaiting_review" and not app.approved_by_user and not s.query(M.Receipt).count()
    assert not P.authorize_submission(s, app.id, "user").allowed

def test_prepare_with_nothing_eligible(s):
    cand = S.seed_candidate(s); r = AS.handle(s, cand, "Prepare applications for my five strongest eligible matches")
    assert r["results"] == [] and "nothing" in r["reply"].lower() and s.query(M.Application).count() == 0

def test_submitted_this_week_reports_truthfully(s):
    cand, a, b, c = seed(s); assert "No confirmed submissions" in AS.handle(s, cand, "Show every application submitted this week")["reply"]
    ap = S.create_application(s, cand, a); ap.state = "submitted"; s.commit()
    r = AS.handle(s, cand, "Show every application submitted this week"); assert r["results"][0]["application_id"] == ap.id

def test_pause_and_no_reenable(s):
    cand, *_ = seed(s); AS.handle(s, cand, "Pause Auto Apply immediately"); assert P.get_setting(s, "emergency_stop", False) is True
    AS.handle(s, cand, "turn on automation again"); assert P.get_setting(s, "emergency_stop", False) is True

def test_assistant_endpoint_and_unknown(s, client):
    assert "I can:" in client.post("/api/assistant", json={"message": "tell me a joke"}).json()["reply"]
