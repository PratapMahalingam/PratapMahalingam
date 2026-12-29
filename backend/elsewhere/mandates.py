"""Standing authorisation ("mandate"): the owner's scoped, expiring, revocable permission for autonomous submission.

It replaces per-item approval ONLY for autonomous actors, and only inside its scope. It is created exclusively with the owner's
password (interactive session/TTY), lasts at most 30 days, and `policy.authorize_submission` still applies every other gate
(emergency stop, duplicates, hard eligibility, caps, per-company limits). It never covers academic applications, referee requests,
signatures, legal declarations or answers the candidate has not supplied: those pause the single application for the owner.
"""
from __future__ import annotations
import datetime as dt, hashlib, json
from sqlalchemy import select, func
from . import models as M, auth as AU
from .policy import audit, set_setting, get_setting, DEFAULT_AUTO

MAX_DAYS = 30
AUTONOMOUS_ACTORS = ("autonomous", "scheduler", "eva-apply")
OK_VISA = ("visa_sponsorship_confirmed", "work_permit_assistance_confirmed", "international_remote_supported")
DEFAULT_SCOPE = {"kinds": ["job"], "daily_cap": 5, "weekly_cap": 20, "min_score": 55, "countries": [], "exclude_countries": [],
                 "require_visa_confirmed": True, "tiers": ["eligible"]}

def scope_hash(scope: dict) -> str: return hashlib.sha256(json.dumps(scope, sort_keys=True).encode()).hexdigest()

def grant(s, *, user_id: int, password: str, scope: dict | None = None, days: int = MAX_DAYS, now: dt.datetime | None = None) -> M.Mandate:
    now = now or M.now()
    if not 1 <= days <= MAX_DAYS: raise ValueError(f"a mandate lasts 1-{MAX_DAYS} days")
    sc = {**DEFAULT_SCOPE, **(scope or {})}
    if set(sc["kinds"]) - {"job"}: raise ValueError("mandates cover job applications only; academic submissions always need the owner")
    if not sc["require_visa_confirmed"]: raise ValueError("a mandate must require confirmed visa/work-permit support")
    u = AU.reauth(s, user_id, password, now)
    for old in s.scalars(select(M.Mandate).where(M.Mandate.status == "active")): old.status = "revoked"
    md = M.Mandate(scope=sc, scope_hash=scope_hash(sc), approver_user_id=u.id, created_at=now, expires_at=now + dt.timedelta(days=days))
    s.add(md); s.flush()
    cfg = get_setting(s, "auto_apply", DEFAULT_AUTO)
    set_setting(s, "auto_apply", {**cfg, "enabled": True, "daily_cap": sc["daily_cap"], "weekly_cap": sc["weekly_cap"], "min_score": sc["min_score"],
                                  "require_visa_confirmed": True, "country_filter": sc["countries"]})
    audit(s, f"user:{u.id}", "mandate_granted", mandate_id=md.id, scope_hash=md.scope_hash, expires_at=md.expires_at.isoformat(), scope=sc)
    return md

def revoke_all(s, actor: str) -> int:
    n = 0
    for md in s.scalars(select(M.Mandate).where(M.Mandate.status == "active")): md.status = "revoked"; n += 1
    cfg = get_setting(s, "auto_apply", DEFAULT_AUTO); set_setting(s, "auto_apply", {**cfg, "enabled": False})
    audit(s, actor, "mandate_revoked", count=n); return n

def active(s, now: dt.datetime | None = None) -> M.Mandate | None:
    now = now or M.now()
    for md in s.scalars(select(M.Mandate).where(M.Mandate.status == "active").order_by(M.Mandate.id.desc())):
        if md.expires_at <= now: md.status = "expired"; continue
        if md.scope_hash != scope_hash(md.scope): md.status = "revoked"; audit(s, "policy", "mandate_tampered", mandate_id=md.id); continue
        return md
    return None

def covers(s, app: M.Application, actor: str, now: dt.datetime | None = None) -> tuple[M.Mandate | None, str | None]:
    """Return (mandate, None) when an active mandate covers this autonomous submission, else (None, reason)."""
    now = now or M.now()
    if actor not in AUTONOMOUS_ACTORS: return None, "explicit per-application user approval required"
    md = active(s, now)
    if md is None: return None, "no active standing authorisation; explicit per-application approval required"
    sc = md.scope; j = app.job
    if app.mode != "autonomous": return None, "application is not in autonomous mode"
    if j.country in sc["exclude_countries"]: return None, f"country {j.country} excluded by the mandate"
    if sc["countries"] and j.country not in sc["countries"] and not j.remote: return None, "country outside the mandate"
    va = j.visa
    if not va or va.visa_class not in OK_VISA: return None, "visa/work-permit support not confirmed: outside the mandate"
    m = s.scalar(select(M.Match).where(M.Match.candidate_id == app.candidate_id, M.Match.job_id == app.job_id))
    if not m or not m.eligible or m.detail.get("tier") not in sc["tiers"]: return None, "match tier outside the mandate"
    if (m.score or 0) < sc["min_score"]: return None, f"score below the mandate minimum {sc['min_score']}"
    n = s.scalar(select(func.count()).select_from(M.Application).where(M.Application.mode == "autonomous", M.Application.state.in_(("submitted", "applying", "submission_uncertain")),
                                                                     M.Application.updated_at >= now - dt.timedelta(days=1)))
    if n >= sc["daily_cap"]: return None, f"mandate daily cap reached ({n}/{sc['daily_cap']})"
    return md, None

def use(s, md: M.Mandate, application_id: int):
    md.uses += 1; audit(s, "policy", "mandate_used", mandate_id=md.id, application_id=application_id)
