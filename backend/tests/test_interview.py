import pytest
from elsewhere import services as S, interview as IV, models as M

def _setup(s, desc, visa_class=None, evidence=None, confirmed=True):
    cand = S.seed_candidate(s); cand.cv_imported = True
    cand.evidence = evidence if evidence is not None else [{"id": "e1", "kind": "experience", "text": "Built ETL pipelines in Python and SQL for 2M daily events", "verified": True},
                                                           {"id": "e2", "kind": "achievement", "text": "Cut report time by 40% using dbt", "verified": True}]
    s.add(M.CandidateProfile(candidate_id=cand.id, data={}, raw_text="", confirmed=confirmed))
    c = S.add_company(s, "Acme", "lever", "acme")
    j = M.Job(company_id=c.id, canonical_key="lever:acme:1", fingerprint="f", content_hash="h", title="Data Engineer", description=desc, job_url="https://x")
    s.add(j); s.flush()
    if visa_class: s.add(M.VisaAssessment(job_id=j.id, visa_class=visa_class, relocation_class="relocation_not_stated", evidence=[{"quote": "We offer visa sponsorship", "source_url": "https://x", "kind": "pos"}], confidence=0.85)); s.flush(); s.refresh(j)
    return cand, j

def test_pack_is_evidence_grounded(s):
    cand, j = _setup(s, "You will use Python, SQL and Kubernetes. We offer visa sponsorship.", "visa_sponsorship_confirmed")
    p = IV.prep_pack(s, cand, j)
    strong = {t["topic"] for t in p["strong_topics"]}; gaps = {t["topic"] for t in p["gap_topics"]}
    assert {"python", "sql"} <= strong and "kubernetes" in gaps and "dbt" not in strong | gaps
    ids = {e["id"] for t in p["strong_topics"] for e in t["your_evidence"]}; assert ids <= {"e1", "e2"}
    assert all("Do not claim" in g["advice"] for g in p["gap_topics"])
    assert any("visa" in q.lower() for q in p["questions_to_ask"]) and p["visa_and_relocation"]["class"] == "visa_sponsorship_confirmed"

def test_unavailable_sponsorship_is_flagged_not_assumed(s):
    cand, j = _setup(s, "Python role.", "sponsorship_unavailable")
    p = IV.prep_pack(s, cand, j)
    assert "unavailable" in p["visa_and_relocation"]["notes"][0] and any("confirm whether visa sponsorship" in q for q in p["questions_to_ask"])

def test_requires_confirmed_profile(s):
    cand, j = _setup(s, "Python", confirmed=False)
    with pytest.raises(ValueError): IV.prep_pack(s, cand, j)
    cand.cv_imported = False
    with pytest.raises(ValueError): IV.prep_pack(s, cand, j)

def test_endpoint_conflict_without_cv_and_auth(client):
    from fastapi.testclient import TestClient
    from elsewhere.api import app
    assert TestClient(app).get("/api/jobs/1/interview-prep").status_code == 401
    assert client.get("/api/jobs/999/interview-prep").status_code == 404
