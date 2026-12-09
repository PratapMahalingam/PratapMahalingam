"""Per-submission approvals, enforced in the backend (not by prompts or agent instructions).

An approval is created only by `approve()`, which needs (1) the owner's user id from an interactive session or TTY and (2) the owner's password.
It is bound to a payload hash covering employer, vacancy, posting content, form URL, résumé hash and every answer. It expires, is single-use,
and `policy.authorize_submission` refuses any submission whose payload hash differs. API tokens (cli/mcp/extension) can never approve.
"""
from __future__ import annotations
import datetime as dt, hashlib, json
from sqlalchemy import select
from . import models as M, auth as AU
from .policy import audit

TTL = dt.timedelta(hours=24)
APPROVABLE = ("shortlisted", "preparing", "awaiting_review")

def file_sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""): h.update(chunk)
    return h.hexdigest()

def build_packet(s, app: M.Application, *, form_url: str, resume_sha256: str, answers: dict) -> dict:
    j = app.job
    return {"v": 1, "application_id": app.id, "employer": j.company.name, "company_id": j.company_id, "job_id": j.id, "title": j.title,
            "canonical_key": j.canonical_key, "fingerprint": j.fingerprint, "posting_content_hash": j.content_hash, "job_url": j.job_url,
            "form_url": form_url, "resume_sha256": resume_sha256, "answers": {k: ("" if v is None else str(v)) for k, v in sorted(answers.items())}}

def packet_hash(packet: dict) -> str:
    return hashlib.sha256(json.dumps(packet, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode()).hexdigest()

def _summary(packet: dict) -> dict:     # what is stored: no answer values (they may be personal data)
    keep = ("employer", "title", "canonical_key", "job_url", "form_url", "resume_sha256", "posting_content_hash")
    return {**{k: packet[k] for k in keep}, "answer_keys": sorted(packet["answers"]), "answers_sha256": hashlib.sha256(json.dumps(packet["answers"], sort_keys=True).encode()).hexdigest()}

def approve(s, application_id: int, *, user_id: int, password: str, packet: dict, expected_hash: str, now: dt.datetime | None = None) -> M.Approval:
    """Record approval of exactly `packet`. `expected_hash` is the hash the user was shown; it must match the recomputed one."""
    now = now or M.now()
    a = s.get(M.Application, application_id)
    if a is None: raise LookupError("application not found")
    if packet_hash(packet) != expected_hash: raise ValueError("payload hash mismatch: what you reviewed is not what would be submitted")
    if packet["application_id"] != a.id or packet["job_id"] != a.job_id: raise ValueError("packet does not belong to this application")
    if a.state not in APPROVABLE: raise ValueError(f"application in state '{a.state}' cannot be approved")
    u = AU.reauth(s, user_id, password, now)
    for old in s.scalars(select(M.Approval).where(M.Approval.application_id == a.id, M.Approval.status == "active")): old.status = "revoked"
    ap = M.Approval(application_id=a.id, payload_hash=expected_hash, summary=_summary(packet), approver_user_id=u.id, created_at=now, expires_at=now + TTL)
    s.add(ap); a.approved_by_user = True
    if a.state in ("shortlisted", "preparing"): a.state = "awaiting_review"
    s.flush(); audit(s, f"user:{u.id}", "approved", application_id=a.id, approval_id=ap.id, payload_hash=expected_hash, employer=packet["employer"], job_id=a.job_id)
    return ap

def revoke(s, application_id: int, actor: str) -> int:
    n = 0
    for ap in s.scalars(select(M.Approval).where(M.Approval.application_id == application_id, M.Approval.status == "active")): ap.status = "revoked"; n += 1
    a = s.get(M.Application, application_id)
    if a: a.approved_by_user = False
    audit(s, actor, "approval_revoked", application_id=application_id, count=n); return n

def check(s, application_id: int, payload_hash: str | None, now: dt.datetime | None = None) -> tuple[M.Approval | None, str | None]:
    """Return (approval, None) if a valid approval for exactly this payload exists, else (None, reason)."""
    now = now or M.now()
    aps = list(s.scalars(select(M.Approval).where(M.Approval.application_id == application_id).order_by(M.Approval.id.desc())))
    if not aps: return None, "explicit per-application user approval required"
    live = [x for x in aps if x.status == "active"]
    if not live:
        return None, "the approval was already used" if aps[0].status == "consumed" else "the approval was revoked; approve again"
    ap = live[0]
    if ap.expires_at <= now: return None, "approval expired; review and approve again"
    if not payload_hash: return None, "approval cannot be checked without the exact submission payload hash"
    if ap.payload_hash != payload_hash: return None, "approval is for a different payload (employer, vacancy, résumé, form or answers changed); review and approve again"
    return ap, None

def consume(s, ap: M.Approval, now: dt.datetime | None = None):
    ap.status = "consumed"; ap.consumed_at = now or M.now()
    a = s.get(M.Application, ap.application_id); a.approved_by_user = False
    audit(s, "policy", "approval_consumed", application_id=ap.application_id, approval_id=ap.id)
