"""Candidate data export, deletion and retention. Vacancy/company data is public and is kept; personal data is exportable and erasable."""
from __future__ import annotations
import datetime as dt
from sqlalchemy import select, delete
from . import models as M
from .policy import audit

def _row(o): return {c.name: getattr(o, c.name) for c in o.__table__.columns}

def export_all(s) -> dict:
    out = {"exported_at": M.now().isoformat()}
    for name, model in (("candidates", M.Candidate), ("profiles", M.CandidateProfile), ("applications", M.Application), ("receipts", M.Receipt),
                        ("documents", M.GeneratedDocument), ("matches", M.Match), ("audit_log", M.AuditLog)):
        out[name] = [_row(o) for o in s.scalars(select(model))]
    out["credentials_metadata"] = [{"host": c.host, "username": c.username, "label": c.label} for c in s.scalars(select(M.Credential))]   # secrets never exported
    return out

def delete_candidate_data(s) -> dict:
    n = {}
    for name, model in (("receipts", M.Receipt), ("documents", M.GeneratedDocument), ("applications", M.Application), ("matches", M.Match), ("profiles", M.CandidateProfile), ("credentials", M.Credential)):
        n[name] = s.execute(delete(model)).rowcount
    for c in s.scalars(select(M.Candidate)): c.evidence = []; c.cv_imported = False; c.preferences = {}
    audit(s, "user", "candidate_data_deleted", counts=n); return n

def purge_old_drafts(s, days: int) -> int:
    """Retention: delete never-submitted generated drafts older than `days`. Submitted documents are kept (receipt integrity)."""
    cutoff = M.now() - dt.timedelta(days=days)
    n = s.execute(delete(M.GeneratedDocument).where(M.GeneratedDocument.status == "draft", M.GeneratedDocument.created_at < cutoff, M.GeneratedDocument.application_id.is_(None))).rowcount
    audit(s, "system", "retention_purge", days=days, deleted=n); return n
