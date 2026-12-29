"""Single submission-authorisation function. API, CLI, MCP and scheduler must all call `authorize_submission`."""
from __future__ import annotations
import datetime as dt
from dataclasses import dataclass, field
from sqlalchemy import select, func
from . import models as M

SUBMITTED_LIKE = ("submitted", "interviewing", "offer", "rejected", "no_response", "withdrawn", "submission_uncertain", "applying")
DEFAULT_LIMITS = {"per_company_30d": 3, "interview_pause_days": 60}
DEFAULT_AUTO = {"enabled": False, "daily_cap": 5, "weekly_cap": 20, "min_score": 60, "require_visa_confirmed": True,
                "company_blocklist": [], "company_allowlist": [], "country_filter": []}

@dataclass
class Decision:
    allowed: bool
    reasons: list[str] = field(default_factory=list)

def get_setting(s, key, default):
    r = s.get(M.Settings, key)
    return {**default, **r.value} if r and isinstance(default, dict) else (r.value if r else default)

def set_setting(s, key, value):
    r = s.get(M.Settings, key)
    if r: r.value = value
    else: s.add(M.Settings(key=key, value=value))

def audit(s, actor, action, **detail):
    """Append-only, hash-chained (tamper-evident) audit entry; secrets are redacted before storage."""
    import hashlib, json
    from .security import redact
    detail = redact(detail); s.flush()
    prev = s.scalar(select(M.AuditLog.hash).order_by(M.AuditLog.id.desc()).limit(1))
    e = M.AuditLog(actor=actor, action=action, detail=detail, prev_hash=prev); e.at = M.now()
    e.hash = hashlib.sha256((str(prev) + actor + action + json.dumps(detail, sort_keys=True, default=str) + e.at.isoformat()).encode()).hexdigest()
    s.add(e)

def verify_audit_chain(s) -> tuple[bool, int | None]:
    import hashlib, json
    prev = None
    for e in s.scalars(select(M.AuditLog).order_by(M.AuditLog.id)):
        if e.hash is None: continue                      # entries written before chaining existed
        exp = hashlib.sha256((str(prev) + e.actor + e.action + json.dumps(e.detail, sort_keys=True, default=str) + e.at.isoformat()).encode()).hexdigest()
        if e.prev_hash != prev or e.hash != exp: return False, e.id
        prev = e.hash
    return True, None

def authorize_submission(s, application_id: int, actor: str, *, packet_hash: str | None = None, consume: bool = False, now: dt.datetime | None = None) -> Decision:
    from . import approvals as AP
    now = now or M.now()
    a = s.get(M.Application, application_id)
    d = Decision(True)
    def deny(r): d.allowed = False; d.reasons.append(r)
    if a is None: return Decision(False, ["application not found"])
    if get_setting(s, "emergency_stop", False): deny("emergency stop is active")
    AUTO = ("scheduler", "autonomous", "eva-apply")   # every autonomous actor gets the autonomous gates (mirrors mandates.AUTONOMOUS_ACTORS)
    if get_setting(s, "automation_paused", False) and actor in AUTO: deny("automation is paused")
    if a.state == "submission_uncertain": deny("previous outcome uncertain; never auto-retried, user must verify manually")
    if a.state in ("submitted", "interviewing", "offer", "rejected", "applying"): deny(f"already {a.state}")
    if a.state not in ("awaiting_review", "approved", "preparing", "shortlisted"): deny(f"state '{a.state}' cannot be submitted")
    dup = s.scalar(select(M.Application).where(M.Application.candidate_id == a.candidate_id, M.Application.dedupe_key == a.dedupe_key,
                    M.Application.id != a.id, M.Application.state.in_(SUBMITTED_LIKE)))
    if dup: deny(f"duplicate of application {dup.id} (same vacancy under another URL/source)")
    m = s.scalar(select(M.Match).where(M.Match.candidate_id == a.candidate_id, M.Match.job_id == a.job_id))
    if not m or not m.eligible: deny("job does not pass hard eligibility gates (visa/work authorisation, country, freshness)")
    if a.job.status in ("expired", "duplicate"): deny(f"job is {a.job.status}")
    lim = get_setting(s, "limits", DEFAULT_LIMITS)
    same_co = s.scalars(select(M.Application).where(M.Application.candidate_id == a.candidate_id, M.Application.id != a.id, M.Application.state.in_(SUBMITTED_LIKE),
                        M.Application.updated_at >= now - dt.timedelta(days=30)))
    same_co = [x for x in same_co if x.job.company_id == a.job.company_id]
    if len(same_co) >= lim["per_company_30d"]: deny(f"per-company limit reached ({len(same_co)}/{lim['per_company_30d']} in 30 days)")
    for x in same_co:   # pause while interviewing/offer at this company
        if x.state in ("interviewing", "offer") and now - x.updated_at < dt.timedelta(days=lim["interview_pause_days"]): deny(f"paused: already {x.state} at this company")
    if actor in AUTO:
        cfg = get_setting(s, "auto_apply", DEFAULT_AUTO)
        if a.mode != "autonomous" or not cfg["enabled"]: deny("autonomous mode not explicitly enabled")
        else:
            if m and (m.score or 0) < cfg["min_score"]: deny(f"score below autonomous minimum {cfg['min_score']}")
            co = a.job.company.name.lower()
            if co in [x.lower() for x in cfg["company_blocklist"]]: deny("company blocklisted")
            if cfg["company_allowlist"] and co not in [x.lower() for x in cfg["company_allowlist"]]: deny("company not in allowlist")
            if cfg["country_filter"] and a.job.country not in cfg["country_filter"]: deny("country not in allowed list")
            if cfg["require_visa_confirmed"] and a.job.visa and a.job.visa.visa_class not in ("visa_sponsorship_confirmed", "work_permit_assistance_confirmed", "international_remote_supported"):
                deny("visa support not confirmed")
            for label, days, cap in (("daily", 1, cfg["daily_cap"]), ("weekly", 7, cfg["weekly_cap"])):
                n = s.scalar(select(func.count()).select_from(M.Application).where(M.Application.candidate_id == a.candidate_id,
                    M.Application.mode == "autonomous", M.Application.state.in_(SUBMITTED_LIKE), M.Application.updated_at >= now - dt.timedelta(days=days)))
                if n >= cap: deny(f"{label} cap reached ({n}/{cap})")
    # EVERY actor (manual, scheduler, autonomous, agent) needs a valid, unexpired, unused approval bound to this exact payload.
    # ...or, for autonomous actors only, an active owner-signed standing mandate whose scope covers this exact application.
    ap, why = AP.check(s, a.id, packet_hash, now); md = None
    if ap is None:
        from . import mandates as MD
        md, mwhy = MD.covers(s, a, actor, now)
        if md is None: deny(why if actor not in MD.AUTONOMOUS_ACTORS else f"{why}; {mwhy}")
    if d.allowed and consume:
        if ap is not None: AP.consume(s, ap, now)
        elif md is not None:
            from . import mandates as MD
            MD.use(s, md, a.id); a.state = "applying"
    audit(s, actor, "authorize_submission", application_id=a.id, allowed=d.allowed, consumed=bool(d.allowed and consume), reasons=d.reasons,
          basis="approval" if ap is not None else "mandate" if md is not None else None)
    return d
