from __future__ import annotations
import hashlib, pathlib
from sqlalchemy import select
from . import models as M, cv as CV
from .policy import audit

def import_cv(s, cand: M.Candidate, path: str | None = None, *, text: str | None = None, filename: str | None = None) -> dict:
    """Parse a CV into a profile. Not usable for tailoring until `confirm_profile` is called by the user."""
    if path:
        p = pathlib.Path(path); data = p.read_bytes(); filename = p.name; text = CV.extract_text(data, p.name)
    if not text or not text.strip(): raise ValueError("no text could be extracted from the CV (scanned image PDFs need OCR, which is not implemented)")
    parsed = CV.parse_cv(text, filename or "pasted-cv")
    existing = get_profile_row(s, cand)
    prev = (existing.data if existing else {})
    for k in ("work_authorisation", "preferences", "answer_bank"):   # preserve user-entered sections across re-imports
        if k in prev: parsed[k] = prev[k]
    row = existing or M.CandidateProfile(candidate_id=cand.id)
    row.data = parsed; row.raw_text = text; row.source_filename = filename; row.source_sha256 = parsed["source_sha256"]; row.confirmed = False
    if row.id is None: s.add(row)
    cand.cv_imported = False; audit(s, "user", "cv_imported", candidate_id=cand.id, sha=row.source_sha256[:12])
    return parsed

def get_profile_row(s, cand) -> M.CandidateProfile | None:
    return s.scalar(select(M.CandidateProfile).where(M.CandidateProfile.candidate_id == cand.id))

def confirm_profile(s, cand: M.Candidate) -> None:
    row = get_profile_row(s, cand)
    if not row: raise ValueError("no profile imported")
    row.confirmed = True; cand.cv_imported = True
    cand.evidence = row.data["evidence"]; cand.links = {**(cand.links or {}), **row.data["personal"]["links"]}
    audit(s, "user", "profile_confirmed", candidate_id=cand.id)

def require_confirmed(s, cand) -> dict:
    row = get_profile_row(s, cand)
    if not row or not row.confirmed: raise PermissionError("profile not imported/confirmed: import your CV and confirm the parsed content first")
    return row.data

def set_work_authorisation(s, cand, country: str, *, authorised: bool, requires_sponsorship: bool, basis: str | None = None, visa_type: str | None = None, notes: str | None = None):
    """Explicit, user-supplied only. Never inferred. `authorised`/`requires_sponsorship` are the user's own statements."""
    row = get_profile_row(s, cand)
    if not row: raise ValueError("import a CV first")
    wa = dict(row.data.get("work_authorisation", {}))
    wa[country] = {"authorised": authorised, "requires_sponsorship": requires_sponsorship, "basis": basis, "visa_type": visa_type, "notes": notes, "source": "user-stated"}
    row.data = {**row.data, "work_authorisation": wa}
    prefs = dict(cand.preferences or {}); prefs["work_authorised_countries"] = sorted(c for c, v in wa.items() if v["authorised"])
    cand.preferences = prefs; audit(s, "user", "work_authorisation_set", country=country)

def set_preferences(s, cand, **prefs):
    row = get_profile_row(s, cand)
    if not row: raise ValueError("import a CV first")
    row.data = {**row.data, "preferences": {**row.data.get("preferences", {}), **prefs}}
    cand.preferences = {**(cand.preferences or {}), **prefs}; audit(s, "user", "preferences_set", keys=sorted(prefs))
