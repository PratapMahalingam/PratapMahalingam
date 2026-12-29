"""Durable scheduling. Slots are computed from user settings (default: 4 runs/day, 6h apart). State lives in the DB (ScheduledRun), so a restart
neither loses nor double-runs a slot. A run = scan due companies -> match -> shortlist/prepare. It NEVER submits by itself: submission goes through
policy.authorize_submission and a submission-capable executor, and none exists for real employer systems yet."""
from __future__ import annotations
import datetime as dt
from sqlalchemy import select
from . import models as M, services as S, policy as P
from .db import session, init_db

DEFAULT_SCHEDULE = {"times": ["02:00", "08:00", "14:00", "20:00"], "utc_offset_minutes": 0, "enabled": False, "stale_after_minutes": 60, "max_new_applications_per_run": 10}

def slots_due(now: dt.datetime, cfg: dict) -> list[str]:
    """Slots of today (user local time) whose time has passed. Missed slots from earlier today are included (catch-up), earlier days are not."""
    local = now + dt.timedelta(minutes=cfg["utc_offset_minutes"]); out = []
    for t in cfg["times"]:
        h, m = map(int, t.split(":")); slot = local.replace(hour=h, minute=m, second=0, microsecond=0)
        if slot <= local: out.append(slot.strftime("%Y-%m-%dT%H:%M"))
    return out

def recover_stale(s, cfg, now):
    n = 0
    for r in s.scalars(select(M.ScheduledRun).where(M.ScheduledRun.status == "running")):
        if now - r.started_at > dt.timedelta(minutes=cfg["stale_after_minutes"]): r.status = "recovered"; r.finished_at = now; n += 1   # not re-run: slot is consumed, partial work is idempotent
    return n

def run_cycle(s, now: dt.datetime | None = None, fetch=S.http_fetch) -> list[dict]:
    now = now or M.now(); cfg = P.get_setting(s, "schedule", DEFAULT_SCHEDULE); results = []
    if not cfg["enabled"]: return [{"skipped": "scheduler disabled"}]
    if P.get_setting(s, "emergency_stop", False): return [{"skipped": "emergency stop active"}]
    recover_stale(s, cfg, now)
    for slot in slots_due(now, cfg):
        if s.scalar(select(M.ScheduledRun).where(M.ScheduledRun.slot == slot)): continue
        r = M.ScheduledRun(slot=slot, started_at=now); s.add(r); s.commit()        # claim BEFORE work (crash-safe, no double run)
        try:
            summary = execute_run(s, cfg, now, fetch); r.status = "done"; r.summary = summary
        except Exception as e:  # noqa
            r.status = "failed"; r.summary = {"error": f"{type(e).__name__}: {e}"[:300]}
        r.finished_at = M.now(); P.audit(s, "scheduler", "run_finished", slot=slot, status=r.status); s.commit(); results.append({"slot": slot, **r.summary, "status": r.status})
    return results

def execute_run(s, cfg, now, fetch) -> dict:
    scanned = 0; failed = 0
    for c in s.scalars(select(M.Company).where(M.Company.crawl_allowed == True)):  # noqa
        if c.last_successful_scan and now - c.last_successful_scan < dt.timedelta(hours=c.scan_interval_hours): continue
        r = S.scan_company(s, c, fetch=fetch); scanned += r["ok"]; failed += (not r["ok"]); s.commit()
    cand = S.seed_candidate(s); m = S.run_matching(s, cand)
    auto = P.get_setting(s, "auto_apply", P.DEFAULT_AUTO); created = 0
    q = select(M.Match).where(M.Match.candidate_id == cand.id, M.Match.eligible == True).order_by(M.Match.score.desc())  # noqa
    for mt in s.scalars(q):
        if created >= cfg["max_new_applications_per_run"]: break
        j = s.get(M.Job, mt.job_id)
        if s.scalar(select(M.Application.id).where(M.Application.candidate_id == cand.id, M.Application.dedupe_key == j.fingerprint)): continue
        a = S.create_application(s, cand, j, mode="autonomous" if auto["enabled"] else "review"); created += 1
        if not auto["enabled"]: a.state = "awaiting_review"
    return {"companies_scanned": scanned, "scan_failures": failed, "evaluated": m["evaluated"], "eligible": m["eligible"], "applications_prepared": created,
            "submitted": 0, "note": "runs prepare applications only; no submission executor exists for real employer systems"}

def start_background(poll_seconds: int = 300):
    """Local-first runner: APScheduler polls run_cycle. State is in the DB, so restarting the process is safe."""
    from apscheduler.schedulers.blocking import BlockingScheduler
    init_db(); sch = BlockingScheduler()
    def tick():
        with session() as s: run_cycle(s)
    sch.add_job(tick, "interval", seconds=poll_seconds, max_instances=1, coalesce=True, next_run_time=dt.datetime.now())
    sch.start()
