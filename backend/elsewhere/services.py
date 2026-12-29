from __future__ import annotations
import hashlib, re, time, httpx
from collections import Counter
from typing import Callable
from sqlalchemy import select
from . import models as M, visa as V, matching
from .adapters import ADAPTERS, detect_ats
from .adapters.base import RawJob
from .policy import authorize_submission, audit, get_setting, set_setting

UA = "ElsewhereAI/0.1 (personal job-search agent; public ATS APIs only)"

def http_fetch(url: str):
    r = httpx.get(url, headers={"User-Agent": UA}, timeout=60, follow_redirects=True)
    r.raise_for_status()
    return r.text if "xml" in r.headers.get("content-type", "") else r.json()   # Personio serves XML

def _norm(t): return re.sub(r"[^a-z0-9]+", " ", (t or "").lower()).strip()
def fingerprint(company: str, title: str, country: str | None, location: str | None) -> str:
    return hashlib.sha1(f"{_norm(company)}|{_norm(title)}|{_norm(country or location)}".encode()).hexdigest()
def chash(j: RawJob) -> str: return hashlib.sha256(f"{j.title}|{j.location}|{j.description}".encode()).hexdigest()

def add_company(s, name, ats, board, domain=None, industry=None, hq=None, method="manual", visa_note=None) -> M.Company:
    c = s.scalar(select(M.Company).where(M.Company.ats == ats, M.Company.board_id == board))
    if c: return c
    c = M.Company(name=name, ats=ats, board_id=board, domain=domain, industry=industry, hq=hq, discovery_method=method, visa_policy_note=visa_note)
    s.add(c); s.flush(); return c

def scan_company(s, c: M.Company, fetch: Callable = http_fetch) -> dict:
    """Fetch the public board, upsert jobs by canonical key, expire vanished ones. `verified` only after success."""
    ad = ADAPTERS[c.ats]
    try:
        known = {k.split(":", 2)[2] for k in s.scalars(select(M.Job.canonical_key).where(M.Job.company_id == c.id, M.Job.status != "expired"))}
        raws = ad.fetch(c.board_id, fetch, known)
        if not raws and known and not getattr(ad, "partial_listing", False):
            raise RuntimeError(f"empty listing but {len(known)} known open vacancies: treated as a failed scan, nothing expired")
    except Exception as e:  # noqa
        c.last_scan_error = f"{type(e).__name__}: {e}"[:500]; c.adapter_healthy = False; return {"ok": False, "error": c.last_scan_error}
    seen, new, changed = set(), 0, 0
    for r in raws:
        key = f"{c.ats}:{c.board_id}:{r.external_id}"; seen.add(key)
        if r.unchanged:
            j = s.scalar(select(M.Job).where(M.Job.canonical_key == key))
            if j: j.last_seen = M.now()
            continue
        h = chash(r); j = s.scalar(select(M.Job).where(M.Job.canonical_key == key))
        fp = fingerprint(c.name, r.title, r.country, r.location)
        if j is None:
            j = M.Job(company_id=c.id, canonical_key=key, fingerprint=fp, content_hash=h, title=r.title, location=r.location, country=r.country,
                      remote=r.remote, employment_type=r.employment_type, experience_level=r.experience_level, description=r.description, salary_text=r.salary_text,
                      posted_at=r.posted_at, job_url=r.job_url, apply_url=r.apply_url)
            s.add(j); new += 1
            if s.scalar(select(M.Job.id).where(M.Job.fingerprint == fp, M.Job.canonical_key != key)): j.status = "duplicate"
        else:
            j.last_seen = M.now()
            if j.status == "expired": j.status = "discovered"
            if j.content_hash != h:
                j.content_hash = h; j.title = r.title; j.description = r.description; j.location = r.location; j.country = r.country
                j.posted_at = r.posted_at or j.posted_at; changed += 1
        s.flush()
        if new or changed or j.visa is None: assess_job(s, j)
    gone = 0
    partial = getattr(ad, "partial_listing", False)
    for j in ([] if partial else s.scalars(select(M.Job).where(M.Job.company_id == c.id, M.Job.status != "expired"))):
        if j.canonical_key not in seen: j.status = "expired"; gone += 1
    derive_company_policy(s, c)
    c.last_successful_scan = M.now(); c.last_scan_error = None; c.adapter_healthy = True; c.verified = True
    c.active_vacancy_count = len(seen)
    return {"ok": True, "jobs": len(seen), "new": new, "changed": changed, "expired": gone}

def assess_job(s, j: M.Job) -> M.VisaAssessment:
    r = V.classify(j.description, j.job_url, j.company.visa_policy_note)
    va = j.visa or M.VisaAssessment(job_id=j.id, visa_class="", relocation_class="")
    va.visa_class, va.relocation_class, va.confidence = r.visa_class, r.relocation_class, r.confidence
    va.evidence = [e.__dict__ for e in r.evidence]; va.verified_at = M.now()
    if va.id is None: s.add(va)
    j.visa = va; return va

def derive_company_policy(s, c: M.Company) -> None:
    """If some postings at this employer state sponsorship, other silent postings are 'employer generally sponsors, role unconfirmed'
    (never 'confirmed'). The evidence quote and source URL come from a real posting."""
    jobs = [j for j in s.scalars(select(M.Job).where(M.Job.company_id == c.id, M.Job.status != "expired")) if j.visa]
    pos = [j for j in jobs if j.visa.visa_class == V.SPONSORSHIP_CONFIRMED]
    if not pos: c.visa_policy_note = None; return
    sample = pos[0]; q = next((e["quote"] for e in sample.visa.evidence if e["kind"] == "sponsorship_positive"), "")
    c.visa_policy_note = f"{len(pos)} of {len(jobs)} postings at this employer state sponsorship, e.g. \"{q}\" ({sample.job_url})"
    for j in jobs:
        if j.visa.visa_class == V.UNKNOWN:
            j.visa.visa_class = V.GENERAL_UNCONFIRMED; j.visa.confidence = 0.4
            j.visa.evidence = list(j.visa.evidence) + [{"quote": c.visa_policy_note, "kind": "company_level_note", "source_url": sample.job_url, "confidence": 0.4}]
            j.visa.verified_at = M.now()

def diagnose(s, cand: M.Candidate) -> dict:
    """Explain the match funnel: how many jobs each gate removes, and how many each gate blocks ALONE."""
    codes = {"country": "Located in excluded", "title": "Unpaid/internship", "freshness": "Posted", "date": "Posting date unknown", "immigration": ("Immigration gate", "No confirmed visa", "International-remote wording"),
             "seniority": "Seniority mismatch", "entry_signal": "No early-career signal", "experience": "Requires ~"}
    def code(f):
        for k, v in codes.items():
            if f.startswith(v): return k
        return "other"
    tot = 0; anyfail = Counter(); sole = Counter(); tiers = Counter(); passed = 0
    for m in s.scalars(select(M.Match).where(M.Match.candidate_id == cand.id)):
        tot += 1; fs = {code(f) for f in (m.detail.get("gate_failures") or [])}
        tiers[m.detail.get("tier", "eligible" if m.eligible else "ineligible")] += 1
        for f in fs: anyfail[f] += 1
        if len(fs) == 1: sole[next(iter(fs))] += 1
        if not fs: passed += 1
    return {"evaluated": tot, "tiers": dict(tiers), "failed_gate_any": dict(anyfail.most_common()), "blocked_only_by": dict(sole.most_common())}

PROFILE_SEED = {
    "name": "Pratap Mahalingam",
    "links": {"linkedin": "https://www.linkedin.com/in/pratap-mahalingam-1b5180281/", "github": "https://github.com/PratapMahalingam",
              "portfolio": "https://pratap-ocean-portfolio.vercel.app/"},
    "evidence": [
        {"id": "edu-mba", "kind": "education", "text": "MBA in Artificial Intelligence and Business Analytics", "source": "user-stated in project brief", "verified": False},
        {"id": "edu-bba", "kind": "education", "text": "BBA in Finance and Business Analytics", "source": "user-stated in project brief", "verified": False}],
}
def seed_candidate(s) -> M.Candidate:
    c = s.scalar(select(M.Candidate).where(M.Candidate.name == PROFILE_SEED["name"]))
    if c: return c
    c = M.Candidate(**PROFILE_SEED, preferences={}, cv_imported=False); s.add(c); s.flush(); return c

def run_matching(s, cand: M.Candidate) -> dict:
    n_ok = n_all = 0
    for j in s.scalars(select(M.Job).where(M.Job.status == "discovered")):
        if j.visa is None: continue
        res = matching.evaluate({"title": j.title, "description": j.description, "country": j.country, "remote": j.remote, "posted_at": j.posted_at, "experience_level": j.experience_level},
                                {"visa_class": j.visa.visa_class, "relocation_class": j.visa.relocation_class},
                                {"preferences": cand.preferences, "evidence": cand.evidence, "cv_imported": cand.cv_imported})
        m = s.scalar(select(M.Match).where(M.Match.candidate_id == cand.id, M.Match.job_id == j.id)) or M.Match(candidate_id=cand.id, job_id=j.id, eligible=False)
        m.eligible, m.score, m.detail = res["eligible"], res["score"], res
        s.add(m); n_all += 1; n_ok += res["eligible"]
    return {"evaluated": n_all, "eligible": n_ok}

def create_application(s, cand: M.Candidate, job: M.Job, mode="review") -> M.Application:
    key = job.fingerprint
    a = s.scalar(select(M.Application).where(M.Application.candidate_id == cand.id, M.Application.dedupe_key == key))
    if a: return a
    a = M.Application(candidate_id=cand.id, job_id=job.id, dedupe_key=key, state="shortlisted", mode=mode); s.add(a); s.flush()
    audit(s, "system", "application_created", application_id=a.id); return a

def approve(s, app_id: int, *, user_id: int, password: str, form_url: str, resume_sha256: str, answers: dict, packet_hash: str) -> M.Application:
    """The ONLY way to approve a submission: owner re-authentication + the hash of the exact payload they reviewed. See approvals.py."""
    from . import approvals as AP
    a = s.get(M.Application, app_id)
    if a is None: raise LookupError("application not found")
    AP.approve(s, app_id, user_id=user_id, password=password, packet=AP.build_packet(s, a, form_url=form_url, resume_sha256=resume_sha256, answers=answers), expected_hash=packet_hash)
    return a

def record_outcome(s, app_id: int, *, confirmation_text: str | None, reference: str | None = None, payload: dict | None = None,
                   screenshot: str | None = None, actor="browser-agent") -> M.Application:
    """Only mark `submitted` when confirmation evidence exists; otherwise `submission_uncertain` (never auto-retried)."""
    a = s.get(M.Application, app_id)
    if confirmation_text and confirmation_text.strip():
        used = s.scalar(select(M.Approval).where(M.Approval.application_id == app_id, M.Approval.status == "consumed"))
        mandated = a.state == "applying" and s.scalar(select(M.AuditLog.id).where(M.AuditLog.action == "mandate_used")
                                                      .where(M.AuditLog.detail["application_id"].as_integer() == app_id))
        if used is None and not mandated: raise PermissionError("cannot record 'submitted': no consumed approval or mandate use exists for this application")
        a.state = "submitted"
        s.add(M.Receipt(application_id=a.id, payload=payload or {}, confirmation_text=confirmation_text, confirmation_reference=reference, screenshot_path=screenshot))
    else:
        a.state = "submission_uncertain"
    audit(s, actor, "outcome_recorded", application_id=a.id, state=a.state); return a

def pause_all(s, on=True, actor="user"):
    set_setting(s, "emergency_stop", on); audit(s, actor, "emergency_stop", on=on)
