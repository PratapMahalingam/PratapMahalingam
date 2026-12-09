import json, pathlib, datetime as dt
from tests.conftest import approve_app
from elsewhere import models as M, services as S, policy as P
from elsewhere.adapters import ADAPTERS, detect_ats
FX = pathlib.Path(__file__).parent / "fixtures"
def load(n): return json.loads((FX / n).read_text())

def test_adapter_parsing_real_fixtures():
    gh = ADAPTERS["greenhouse"].parse(load("greenhouse_stripe.json"), "stripe")
    lv = ADAPTERS["lever"].parse(load("lever_palantir.json"), "palantir")
    ab = ADAPTERS["ashby"].parse(load("ashby_ramp.json"), "ramp")
    for jobs in (gh, lv, ab):
        assert len(jobs) >= 1
        for j in jobs: assert j.external_id and j.title and j.job_url and "&lt;" not in j.description
    assert gh[0].posted_at is not None and lv[0].posted_at is not None and ab[0].posted_at is not None

def test_detect_ats():
    assert detect_ats("https://boards.greenhouse.io/stripe/jobs/123") == ("greenhouse", "stripe")
    assert detect_ats("https://jobs.lever.co/palantir/abc") == ("lever", "palantir")
    assert detect_ats("https://jobs.ashbyhq.com/ramp/xyz") == ("ashby", "ramp")
    assert detect_ats("https://example.com/careers")[0] is None

def _mk(s, desc, title="Graduate Data Analyst", country="Germany", age=1, key="1", co="Acme"):
    c = S.add_company(s, co, "greenhouse", co.lower())
    j = M.Job(company_id=c.id, canonical_key=f"greenhouse:{co}:{key}", fingerprint=S.fingerprint(co, title, country, None), content_hash="x", title=title,
              country=country, description=desc, job_url="https://x.test/" + key, posted_at=M.now() - dt.timedelta(days=age))
    s.add(j); s.flush(); S.assess_job(s, j); return j

def test_scan_idempotent_and_expiry(s):
    c = S.add_company(s, "Stripe", "greenhouse", "stripe")
    r = S.scan_company(s, c, fetch=lambda u: load("greenhouse_stripe.json")); s.commit()
    assert r["ok"] and r["new"] == 3 and c.verified and c.last_successful_scan
    r2 = S.scan_company(s, c, fetch=lambda u: load("greenhouse_stripe.json"))
    assert r2["new"] == 0 and r2["expired"] == 0
    half = load("greenhouse_stripe.json"); half["jobs"] = half["jobs"][:2]
    assert S.scan_company(s, c, fetch=lambda u: half)["expired"] == 1

def test_scan_failure_does_not_verify(s):
    c = S.add_company(s, "Nope", "lever", "nope")
    def boom(u): raise RuntimeError("503")
    assert not S.scan_company(s, c, fetch=boom)["ok"] and not c.verified and c.last_successful_scan is None

def test_gates(s):
    cand = S.seed_candidate(s)
    ok = _mk(s, "Visa sponsorship is available. Relocation assistance is provided.", key="a")
    reloc_only = _mk(s, "We offer relocation assistance.", key="b", title="Graduate Analyst B")
    india = _mk(s, "Visa sponsorship is available.", country="India", key="c", title="Graduate Analyst C")
    old = _mk(s, "Visa sponsorship is available.", age=30, key="d", title="Graduate Analyst D")
    intern = _mk(s, "Visa sponsorship is available.", title="Data Analyst Intern", key="e")
    senior = _mk(s, "Visa sponsorship is available.", title="Senior Data Analyst", key="f")
    nosp = _mk(s, "We are unable to sponsor visas.", key="g", title="Graduate Analyst G")
    S.run_matching(s, cand)
    m = {j.canonical_key[-1]: s.query(M.Match).filter_by(job_id=j.id).one() for j in (ok, reloc_only, india, old, intern, senior, nosp)}
    assert m["a"].eligible and m["a"].score
    for k in "bcdefg": assert not m[k].eligible, k
    for k in "cdefg": assert m[k].score is None, k
    assert m["b"].detail["tier"] == "relocation_only" and m["b"].score is not None     # shown for review, never eligible
    assert "relocation alone" in " ".join(m["b"].detail["gate_failures"])

def _app(s, **kw):
    cand = S.seed_candidate(s); j = _mk(s, "Visa sponsorship is available.", **kw); S.run_matching(s, cand)
    return cand, j, S.create_application(s, cand, j)

def test_policy_requires_approval_and_dedupes(s):
    cand, j, a = _app(s)
    assert not P.authorize_submission(s, a.id, "user").allowed
    h = approve_app(s, a); assert P.authorize_submission(s, a.id, "user", packet_hash=h).allowed
    assert P.authorize_submission(s, a.id, "user", consume=True, packet_hash=h).allowed
    # same vacancy under another URL/board -> same application
    j2 = _mk(s, "Visa sponsorship is available.", key="other", co="Acme")
    assert S.create_application(s, cand, j2).id == a.id
    S.record_outcome(s, a.id, confirmation_text="Thank you for applying", reference="R1")
    assert a.state == "submitted" and not P.authorize_submission(s, a.id, "user").allowed

def test_uncertain_never_retried_and_no_confirm_no_submit(s):
    cand, j, a = _app(s); approve_app(s, a)
    S.record_outcome(s, a.id, confirmation_text=None)
    assert a.state == "submission_uncertain" and not s.query(M.Receipt).count()
    d = P.authorize_submission(s, a.id, "user"); assert not d.allowed and "uncertain" in " ".join(d.reasons)

def test_emergency_stop_and_autonomous_scope(s):
    cand, j, a = _app(s); h = approve_app(s, a)
    assert not P.authorize_submission(s, a.id, "scheduler", packet_hash=h).allowed          # autonomous not enabled
    a.mode = "autonomous"; P.set_setting(s, "auto_apply", {"enabled": True, "daily_cap": 1, "min_score": 10})
    assert P.authorize_submission(s, a.id, "scheduler", packet_hash=h).allowed               # caps pass AND the user approved this exact payload
    S.pause_all(s); assert not P.authorize_submission(s, a.id, "user", packet_hash=h).allowed

def test_autonomous_actor_still_needs_individual_approval(s):
    cand, j, a = _app(s, key="auto-noapp"); a.mode = "autonomous"; P.set_setting(s, "auto_apply", {"enabled": True, "daily_cap": 5, "min_score": 10})
    d = P.authorize_submission(s, a.id, "scheduler"); assert not d.allowed and "approval" in " ".join(d.reasons)

def test_autonomous_daily_cap(s):
    cand, j, a = _app(s, key="1", title="Graduate Analyst One"); a.mode = "autonomous"
    P.set_setting(s, "auto_apply", {"enabled": True, "daily_cap": 1, "min_score": 10})
    _, j2, b = _app(s, key="2", title="Graduate Analyst Two", co="Beta"); b.mode = "autonomous"
    a.state = "submitted"
    d = P.authorize_submission(s, b.id, "scheduler"); assert not d.allowed and "daily cap" in " ".join(d.reasons)

def test_ineligible_job_cannot_be_submitted(s):
    cand = S.seed_candidate(s); j = _mk(s, "We cannot sponsor visas."); S.run_matching(s, cand)
    a = S.create_application(s, cand, j); h = approve_app(s, a)
    assert not P.authorize_submission(s, a.id, "user", packet_hash=h).allowed

def test_no_entry_signal_fails(s):
    cand = S.seed_candidate(s); j = _mk(s, "Visa sponsorship is available.", title="Strategic Account Executive", key="z")
    S.run_matching(s, cand)
    m = s.query(M.Match).filter_by(job_id=j.id).one()
    assert not m.eligible and any("early-career" in f for f in m.detail["gate_failures"])

def test_company_level_policy_and_tiers(s):
    cand = S.seed_candidate(s)
    a = _mk(s, "We offer visa sponsorship.", key="p1", title="Graduate Analyst A", co="Gamma")
    b = _mk(s, "Great team, join us.", key="p2", title="Graduate Analyst B", co="Gamma")
    S.derive_company_policy(s, b.company); S.run_matching(s, cand)
    assert b.visa.visa_class == "employer_generally_sponsors_role_unconfirmed"
    assert b.visa.evidence[-1]["source_url"] == a.job_url and "1 of 2 postings" in b.visa.evidence[-1]["quote"]
    mb = s.query(M.Match).filter_by(job_id=b.id).one(); ma = s.query(M.Match).filter_by(job_id=a.id).one()
    assert ma.eligible and ma.detail["tier"] == "eligible"
    assert not mb.eligible and mb.detail["tier"] == "verify_visa" and mb.score is not None     # shown for verification, never auto-eligible
    assert any("NOT confirmed" in r for r in mb.detail["reasons_to_avoid"])
    d = S.diagnose(s, cand); assert d["tiers"]["verify_visa"] == 1 and d["tiers"]["eligible"] == 1

def test_verify_tier_cannot_be_submitted(s):
    from elsewhere import policy as P
    cand = S.seed_candidate(s); _mk(s, "We offer visa sponsorship.", key="q1", title="Graduate Analyst A", co="Delta")
    b = _mk(s, "Great team.", key="q2", title="Graduate Analyst B", co="Delta"); S.derive_company_policy(s, b.company); S.run_matching(s, cand)
    ap = S.create_application(s, cand, b); h = approve_app(s, ap)
    assert not P.authorize_submission(s, ap.id, "user", packet_hash=h).allowed


def test_empty_listing_does_not_expire_jobs(s):
    c = S.add_company(s, "Stripe", "greenhouse", "stripe"); S.scan_company(s, c, fetch=lambda u: load("greenhouse_stripe.json")); s.commit()
    r = S.scan_company(s, c, fetch=lambda u: {"jobs": []})
    assert not r["ok"] and "nothing expired" in r["error"] and s.query(M.Job).filter_by(status="expired").count() == 0 and c.adapter_healthy is False
