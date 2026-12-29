"""Candidate knowledge base: load the private, evidence-linked KB and bootstrap the Elsewhere profile from the owner's own CV.

Facts flow one way: CV text -> Elsewhere parser (with its fabrication guard) -> confirmed profile. The KB adds evidence status
(verified / cv_stated / missing) and the owner's work-authorisation statements. Nothing here is ever inferred into a claim.
"""
from __future__ import annotations
import json
from sqlalchemy import select
from elsewhere import models as M, services as S, profile as PR
from elsewhere.policy import audit
from . import config as C

TARGET_TERMS = ["data analyst", "business analyst", "financial analyst", "research analyst", "risk analyst", "product analyst", "analytics",
                "market intelligence", "commercial analyst", "strategy analyst", "ai evaluation", "graduate", "associate", "junior", "entry level",
                "finance", "machine learning", "python", "sql", "power bi", "tableau", "forecasting", "financial modelling"]

def load_kb() -> dict:
    p = C.private("kb.json")
    if not p.exists(): raise FileNotFoundError(f"knowledge base missing: {p}")
    return json.loads(p.read_text())

def load_cv_text() -> str:
    p = C.private("cv.md")
    if not p.exists(): raise FileNotFoundError(f"CV text missing: {p}")
    return p.read_text()

def settings(kb: dict | None = None) -> dict:
    """Owner-stated settings from the private KB. Nothing about the candidate is hardcoded in this public repository."""
    if kb is None:
        try: kb = load_kb()
        except FileNotFoundError: kb = {}
    return {"greeting_name": "", "authorised_countries": [], "exclude_countries": [], "answers": {}, "english": {}, **(kb.get("owner_settings") or {})}

def answer_bank(kb: dict) -> dict:
    """Only answers the owner has actually given (CV and the owner's stated work preferences). Salary is deliberately absent."""
    per = kb["personal"]; st = settings(kb)
    extra = {k: {"value": v, "source": "owner work preferences"} for k, v in st["answers"].items()}
    return {**extra,
            "first_name": {"value": per["name"].split()[0], "source": "CV"}, "last_name": {"value": per["name"].split()[-1], "source": "CV"},
            "email": {"value": per["email"], "source": "CV"}, "phone": {"value": per["phone"], "source": "owner profile"},
            "linkedin": {"value": per["linkedin"], "source": "CV"}, "github": {"value": per["github"], "source": "CV"},
            "portfolio": {"value": per["portfolio"], "source": "owner brief"}}

def bootstrap(s) -> dict:
    """Idempotent: (re)import the CV text, confirm it (the owner's own published CV), and apply the owner's stated work authorisation."""
    kb = load_kb(); text = load_cv_text(); cand = S.seed_candidate(s)
    row = PR.get_profile_row(s, cand)
    import hashlib
    sha = hashlib.sha256(text.encode()).hexdigest()
    if not row or row.raw_text != text:
        PR.import_cv(s, cand, text=text, filename=settings(kb).get("cv_filename", "cv"))
        PR.confirm_profile(s, cand)
        audit(s, "eva", "profile_confirmed_from_owner_cv", source=kb["authoritative_source"], sha=sha[:12])
    row = PR.get_profile_row(s, cand)
    st = settings(kb)
    wa = {c: {"authorised": True, "requires_sponsorship": False, "basis": "owner-stated", "visa_type": None, "notes": None, "source": "user-stated"} for c in st["authorised_countries"]}
    wa["*"] = {"authorised": False, "requires_sponsorship": True, "basis": "owner-stated", "visa_type": None, "notes": st.get("work_auth_notes"), "source": "user-stated"}
    links = {"linkedin": kb["personal"]["linkedin"], "github": kb["personal"]["github"], "portfolio": kb["personal"]["portfolio"]}
    data = dict(row.data); data["work_authorisation"] = wa; data["answer_bank"] = {**answer_bank(kb), **(data.get("answer_bank") or {})}
    data["personal"] = {**data["personal"], "links": {**data["personal"].get("links", {}), **links}}
    data["kb_evidence_status"] = {e["id"]: e["status"] for grp in ("education", "experience", "projects", "certifications") for e in kb.get(grp, [])}
    row.data = data
    cand.links = {**(cand.links or {}), **links}
    cand.preferences = {**(cand.preferences or {}), "work_authorised_countries": st["authorised_countries"], "exclude_countries": st["exclude_countries"],
                        "target_terms": TARGET_TERMS, "max_job_age_days": 21}
    s.flush()
    return {"candidate_id": cand.id, "confirmed": row.confirmed, "evidence_items": len(row.data.get("evidence", [])),
            "skills": len(row.data.get("skills", [])), "missing": kb.get("missing", []), "conflicts": [c["field"] for c in kb.get("conflicts", [])]}

def candidate(s) -> M.Candidate:
    return s.scalar(select(M.Candidate)) or S.seed_candidate(s)
