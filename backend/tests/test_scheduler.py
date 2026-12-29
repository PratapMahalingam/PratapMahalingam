import datetime as dt
from elsewhere import scheduler as SC, services as S, policy as P, models as M
from tests.test_pipeline import _mk, load

def cfg(**kw): return {**SC.DEFAULT_SCHEDULE, "enabled": True, **kw}
T0 = dt.datetime(2026, 12, 9, 9, 30)

def test_slots_catch_up_same_day_only():
    assert SC.slots_due(T0, cfg()) == ["2026-12-09T02:00", "2026-12-09T08:00"]

def test_disabled_and_emergency_stop(s):
    assert SC.run_cycle(s, T0)[0]["skipped"] == "scheduler disabled"
    P.set_setting(s, "schedule", cfg()); S.pause_all(s); assert "emergency" in SC.run_cycle(s, T0)[0]["skipped"]

def test_runs_each_slot_once_and_is_restart_safe(s):
    P.set_setting(s, "schedule", cfg()); c = S.add_company(s, "Stripe", "greenhouse", "stripe"); s.commit()
    fx = lambda u: load("greenhouse_stripe.json")
    r = SC.run_cycle(s, T0, fetch=fx); assert [x["slot"] for x in r] == ["2026-12-09T02:00", "2026-12-09T08:00"] and all(x["status"] == "done" for x in r)
    assert r[0]["companies_scanned"] == 1 and r[1]["companies_scanned"] == 0        # second slot: scan interval not elapsed
    assert SC.run_cycle(s, T0 + dt.timedelta(minutes=5), fetch=fx) == []             # nothing new due: no double run
    assert s.query(M.ScheduledRun).count() == 2

def test_crashed_run_is_recovered_not_repeated(s):
    P.set_setting(s, "schedule", cfg(times=["08:00"])); s.add(M.ScheduledRun(slot="2026-12-09T08:00", status="running", started_at=T0 - dt.timedelta(hours=3))); s.commit()
    assert SC.run_cycle(s, T0) == [] and s.query(M.ScheduledRun).one().status == "recovered"

def test_failure_is_recorded(s):
    P.set_setting(s, "schedule", cfg(times=["08:00"])); S.add_company(s, "X", "greenhouse", "x"); s.commit()
    def boom(u): raise RuntimeError("down")
    r = SC.run_cycle(s, T0, fetch=boom)[0]; assert r["status"] == "done" and r["scan_failures"] == 1      # per-company failure doesn't kill the run

def test_run_prepares_but_never_submits(s):
    cand = S.seed_candidate(s); P.set_setting(s, "schedule", cfg(times=["08:00"]))
    j = _mk(s, "Visa sponsorship is available.", key="sch1"); j.company.last_successful_scan = T0; s.commit()
    r = SC.run_cycle(s, T0, fetch=lambda u: {})[0]
    a = s.query(M.Application).one(); assert a.state == "awaiting_review" and a.mode == "review" and r["submitted"] == 0 and not s.query(M.Receipt).count()

def test_per_company_limit_and_interview_pause(s):
    cand = S.seed_candidate(s); P.set_setting(s, "limits", {"per_company_30d": 1, "interview_pause_days": 60})
    a = _mk(s, "Visa sponsorship is available.", key="l1", title="Graduate Analyst One", co="Zed"); b = _mk(s, "Visa sponsorship is available.", key="l2", title="Graduate Analyst Two", co="Zed")
    S.run_matching(s, cand); x = S.create_application(s, cand, a); y = S.create_application(s, cand, b); x.state = "submitted"; from tests.conftest import approve_app; h = approve_app(s, y); s.commit()
    d = P.authorize_submission(s, y.id, "user", packet_hash=h); assert not d.allowed and "per-company limit" in " ".join(d.reasons)
    P.set_setting(s, "limits", {"per_company_30d": 9, "interview_pause_days": 60}); x.state = "interviewing"; s.commit()
    assert "paused" in " ".join(P.authorize_submission(s, y.id, "user", packet_hash=h).reasons)
