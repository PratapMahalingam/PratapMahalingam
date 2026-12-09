"""Vacancy URL import. Employer URLs on a supported ATS resolve via that ATS; any page can supply data the USER's own browser captured (extension).
Restricted job boards are never scraped: only user-provided page data is accepted and the employer apply link must be resolved manually."""
from __future__ import annotations
import hashlib
from urllib.parse import urlparse
from sqlalchemy import select
from . import models as M, services as S, jsonld
from .adapters import detect_ats, ADAPTERS
from .adapters.base import RawJob, guess_country

RESTRICTED = ("linkedin.com", "indeed.com", "glassdoor.com", "wellfound.com", "dice.com", "hiring.cafe", "ziprecruiter.com", "monster.com")

def classify_source(url: str) -> str:
    h = (urlparse(url).hostname or "").lower()
    if any(h == d or h.endswith("." + d) for d in RESTRICTED): return "restricted_board"
    return "supported_ats" if detect_ats(url)[0] else "employer_site"

def import_url(s, cand, url: str, page: dict | None = None, fetch=S.http_fetch, allow_local=False) -> dict:
    """`page` = {title, company, description, location, jsonld_html?} captured by the user's browser (optional)."""
    src = classify_source(url); notes = []
    ats, board = detect_ats(url)
    job = None
    if src == "supported_ats":
        c = S.add_company(s, board.title(), ats, board, method="url-import"); r = S.scan_company(s, c, fetch=fetch)
        if r["ok"]:
            ext = _ext_id(ats, url)
            job = next((j for j in s.scalars(select(M.Job).where(M.Job.company_id == c.id)) if ext and j.canonical_key.endswith(":" + ext)), None)
            if not job: notes.append("board scanned but this vacancy id was not found (closed, or older than the scan window)")
        else: notes.append(f"board scan failed: {r['error']}")
    if job is None:
        raws = []
        if page and page.get("jsonld_html"): raws = jsonld.parse_jobposting(page["jsonld_html"], url)
        elif src == "employer_site":
            try: raws = jsonld.fetch_jobposting(url, allow_local=allow_local)
            except Exception as e: notes.append(f"JSON-LD fetch not possible: {type(e).__name__}: {e}")
        if raws: raw = raws[0]
        elif page and page.get("title"):
            raw = RawJob(external_id=hashlib.sha1(url.encode()).hexdigest()[:16], title=page["title"], location=page.get("location"), country=guess_country(page.get("location")), description=page.get("description") or "", job_url=url, apply_url=None)
        else: return {"ok": False, "source": src, "notes": notes + ["no vacancy data: supply title/description from the page (browser extension) for manual import"]}
        name = page.get("company") if page and page.get("company") else (raw.extra.get("hiringOrganization") or urlparse(url).hostname)
        c = S.add_company(s, name, "custom", hashlib.sha1((urlparse(url).hostname or "x").encode()).hexdigest()[:12], domain=urlparse(url).hostname, method="manual-import"); c.verified = False
        key = f"custom:{c.board_id}:{raw.external_id}"
        job = s.scalar(select(M.Job).where(M.Job.canonical_key == key))
        if job is None:
            job = M.Job(company_id=c.id, canonical_key=key, fingerprint=S.fingerprint(c.name, raw.title, raw.country, raw.location), content_hash=S.chash(raw), title=raw.title, location=raw.location,
                        country=raw.country, remote=raw.remote, description=raw.description, posted_at=raw.posted_at, job_url=raw.job_url or url, apply_url=raw.apply_url, salary_text=raw.salary_text)
            s.add(job); s.flush()
            if s.scalar(select(M.Job.id).where(M.Job.fingerprint == job.fingerprint, M.Job.id != job.id)): job.status = "duplicate"; notes.append("duplicate of a vacancy already stored under another source")
        if src == "restricted_board": notes.append("restricted job board: data came from your own browser; find and import the employer's own application URL before applying")
    if job.visa is None: S.assess_job(s, job)
    S.run_matching(s, cand); m = s.scalar(select(M.Match).where(M.Match.candidate_id == cand.id, M.Match.job_id == job.id))
    return {"ok": True, "source": src, "job_id": job.id, "title": job.title, "company": job.company.name, "status": job.status, "notes": notes,
            "visa": job.visa.visa_class, "relocation": job.visa.relocation_class, "evidence": job.visa.evidence[:2], "eligible": bool(m and m.eligible), "tier": m.detail.get("tier") if m else None,
            "score": m.score if m else None, "gate_failures": m.detail.get("gate_failures") if m else None, "apply_url": job.apply_url}

def _ext_id(ats, url):
    import re
    if ats == "greenhouse": m = re.search(r"(?:jobs/|gh_jid=)(\d+)", url)
    elif ats in ("lever", "ashby"): m = re.search(r"/([0-9a-f]{8}-[0-9a-f-]{27})", url)
    elif ats == "smartrecruiters": m = re.search(r"/(\d{10,})", url)
    elif ats == "workable": m = re.search(r"/j/([0-9A-F]{8,})", url, re.I)
    else: m = None
    return m.group(1) if m else None
