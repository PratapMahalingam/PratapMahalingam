"""The daily EVA cycle. Each step is isolated: one failing source or application never stops the others.
Order: guard -> scan -> match/classify -> prepare -> (mandated submit) -> academic ingest -> deadlines -> digest -> export.
Re-running the same day is safe: scans are idempotent, applications dedupe, notifications dedupe by key, `applying` is never retried."""
from __future__ import annotations
import datetime as dt, json, traceback
from sqlalchemy import select, func
from elsewhere import models as M, services as S, policy as P, mandates as MD
from . import models as E, config as C, kb as KB, scoring, scholar, notify as N, apply as AP, history

def _now(): return dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)

def log(s, agent, action, summary, ok=True, **detail):
    s.add(E.Activity(agent=agent, action=action, summary=summary[:2000], detail=detail, ok=ok)); s.flush()

def _health(s, source, ok, count=0, err=None):
    h = s.scalar(select(E.SourceHealth).where(E.SourceHealth.source == source)) or E.SourceHealth(source=source, consecutive_failures=0, last_count=0)
    s.add(h)
    if ok: h.last_ok = _now(); h.last_count = count; h.consecutive_failures = 0; h.last_error = None
    else: h.consecutive_failures = (h.consecutive_failures or 0) + 1; h.last_error = (err or "")[:500]

def scan(s, fetch=S.http_fetch) -> dict:
    ok = bad = 0
    for c in s.scalars(select(M.Company).where(M.Company.verified == True)):  # noqa
        r = S.scan_company(s, c, fetch); src = f"{c.ats}:{c.board_id}"
        _health(s, src, r["ok"], r.get("jobs", 0), r.get("error")); ok += r["ok"]; bad += not r["ok"]
        h = s.scalar(select(E.SourceHealth).where(E.SourceHealth.source == src))
        if h and h.consecutive_failures == 3: N.notify(s, f"source-down:{src}:{_now():%Y%m%d}", "normal", "system", f"Source failing: {c.name}", h.last_error or "")
        s.commit()
    log(s, "scout", "scan", f"Scanned {ok} employer boards ({bad} failed)", ok=bad == 0, ok_count=ok, failed=bad); return {"ok": ok, "failed": bad}

def classify_jobs(s, cand) -> dict:
    S.run_matching(s, cand); counts = {}
    try: degrees = " ".join(json.dumps(e) for e in KB.load_kb().get("education", []) if e.get("status") in ("verified", "cv_stated"))
    except FileNotFoundError: degrees = ""
    for m in s.scalars(select(M.Match).where(M.Match.candidate_id == cand.id)):
        j = s.get(M.Job, m.job_id); d = dict(m.detail or {}); d["eligible"] = m.eligible; d["score"] = m.score
        r = scoring.classify_job({"title": j.title, "description": j.description or "", "status": j.status, "country": j.country, "salary_text": j.salary_text, "kb_degrees": degrees}, d, "ats")
        counts[r["classification"]] = counts.get(r["classification"], 0) + 1
        key = f"job:{j.canonical_key}"
        o = s.scalar(select(E.Opportunity).where(E.Opportunity.key == key))
        if r["classification"] in ("ineligible",) and o is None: continue
        if o is None: o = E.Opportunity(key=key, fingerprint=j.fingerprint, kind="job", source=j.company.ats, title=j.title, url=j.job_url); s.add(o)
        o.organisation = j.company.name; o.country = j.country; o.description = (j.description or "")[:20000]; o.classification = r["classification"]
        o.scores = {**r["scores"], "priority": r["priority"]}; o.industries = r["industries"]; o.last_seen = _now()
        o.reasons = {"decision": r["reasons"], "visa": j.visa.visa_class if j.visa else None, "disclaimer": r["disclaimer"], "job_id": j.id}
        if j.status == "expired": o.status = "expired"
    s.commit(); log(s, "verify", "classify", "Classified vacancies: " + ", ".join(f"{k} {v}" for k, v in sorted(counts.items())), **counts); return counts

def prepare_top(s, cand, limit: int) -> list[dict]:
    """Prepare verified packages for the best eligible, non-duplicate jobs. One failure pauses only that job."""
    rows = s.scalars(select(E.Opportunity).where(E.Opportunity.kind == "job", E.Opportunity.classification.in_(("eligible_ready", "eligible_missing_docs")),
                                                E.Opportunity.status == "discovered")).all()
    rows.sort(key=lambda o: -(o.scores or {}).get("priority", 0)); out = []
    cap = C.DEFAULT_POLICY.get("per_company_30d", 1); since = dt.datetime.utcnow() - dt.timedelta(days=30)
    def recent(company_id):   # EVA applications prepared or sent for this employer in the last 30 days (this run + restored ledger)
        here = s.scalar(select(func.count()).select_from(M.Application).join(M.Job).where(
            M.Job.company_id == company_id, M.Application.created_at >= since, M.Application.state != "withdrawn")) or 0
        ck = history.company_key(s.get(M.Company, company_id).name)
        keys = {a.dedupe_key for a in s.scalars(select(M.Application))}
        restored = s.scalar(select(func.count()).select_from(E.ExternalApplication).where(
            E.ExternalApplication.source == "eva", E.ExternalApplication.company_key == ck, E.ExternalApplication.source_id.not_in(keys),
            (E.ExternalApplication.applied_at == None) | (E.ExternalApplication.applied_at >= since))) or 0   # noqa: E711
        return here + restored
    for o in rows[:limit * 5]:
        if len(out) >= limit: break
        j = s.get(M.Job, (o.reasons or {}).get("job_id"))
        if not j or j.status != "discovered": continue
        if recent(j.company_id) >= cap: continue   # the per-employer limit; the best-ranked role per employer goes first
        try: r = AP.prepare(s, cand, j, mode="autonomous")
        except Exception as e:  # noqa
            s.rollback(); log(s, "forge", "prepare_failed", f"{j.company.name}: {j.title}: {type(e).__name__}", ok=False, error=str(e)[:500]); s.commit(); continue
        o.status = {"duplicate": "dismissed", "stopped": "discovered"}.get(r["state"], "preparing")
        if r["state"] == "stopped": break
        out.append({"company": j.company.name, "title": j.title, **{k: r.get(k) for k in ("state", "application_id", "reason")}})
        if r["state"] == "needs_user_input":
            N.notify(s, f"input:{r['application_id']}", "high", "application", f"Answer needed: {j.company.name}",
                     "; ".join(q["label"] for q in r["plan"]["unresolved"])[:900], link=j.job_url)
        s.commit()
    log(s, "apply", "prepare", f"Prepared {sum(1 for x in out if x['state'] in ('awaiting_review', 'needs_user_input'))} application packages", items=out); return out

def dry_runs(s, limit: int = 3) -> list[dict]:
    """Fill the official form for prepared applications and stop before the final click. Real submission is never part of the cycle:
    it happens one application at a time through `eva submit <id>`, after the runner has recorded an `applying` marker outside this container."""
    out = []
    for a in s.scalars(select(M.Application).where(M.Application.state == "awaiting_review").limit(limit)):
        shot = C.outdir("screenshots") / f"app_{a.id}_dryrun.png"
        if shot.exists(): continue
        try: r = AP.execute(s, a.id, dry_run=True)
        except Exception as e:  # noqa
            s.rollback(); r = {"state": "error", "reason": f"{type(e).__name__}: {e}"[:300]}
        out.append({"application_id": a.id, "company": a.job.company.name, **{k: r.get(k) for k in ("state", "reason")}}); s.commit()
    log(s, "apply", "dry_run", f"Dry-ran {sum(1 for x in out if x['state'] == 'dry_run_ready')} of {len(out)} official forms (nothing sent)", items=out); return out

def submit_one(application_id: int) -> dict:
    """One real submission. Requires an approval or a covering mandate (checked again inside the browser agent)."""
    from elsewhere import db
    C.use_eva_database(); db.init_db(); s = db.session()
    try:
        a = s.get(M.Application, application_id)
        if a is None: return {"state": "error", "reason": "no such application"}
        m, why = MD.covers(s, a, "eva-apply")
        if m is None: return {"state": "not_authorised", "reason": why}
        r = AP.execute(s, application_id, dry_run=False)
        log(s, "apply", "submit", f"{a.job.company.name}: {a.job.title} -> {r.get('state')}", ok=r.get("state") == "submitted"); s.commit()
        if r.get("state") == "submitted":
            N.notify(s, f"submitted:{a.id}", "high", "application", f"Applied: {a.job.company.name} - {a.job.title}", "Confirmation captured.", link=a.job.job_url); s.commit()
        return r
    finally: s.close()

def academic(s) -> dict:
    inbox = C.outdir("scholar_inbox"); n = 0
    for f in sorted(inbox.glob("*.json")):
        done = f.with_suffix(".done")
        if done.exists(): continue
        try: opps = scholar.ingest(s, json.loads(f.read_text())); n += len(opps); done.write_text(_now().isoformat())
        except Exception as e:  # noqa
            log(s, "scholar", "ingest_failed", f"{f.name}: {type(e).__name__}", ok=False)
    for o in s.scalars(select(E.Opportunity).where(E.Opportunity.kind != "job", E.Opportunity.hidden_gem == True, E.Opportunity.status == "discovered")):  # noqa
        N.notify(s, f"gem:{o.key}", "high", "academic", f"Hidden gem: {o.title[:120]}", "; ".join((o.reasons or {}).get("hidden_gem", []))[:900], link=o.url)
    s.commit(); log(s, "scholar", "ingest", f"Ingested {n} academic opportunities"); return {"ingested": n}

def deadlines(s, now=None) -> list[dict]:
    now = now or _now(); out = []
    for o in s.scalars(select(E.Opportunity).where(E.Opportunity.deadline != None, E.Opportunity.deadline >= now,  # noqa
                                                  E.Opportunity.classification.notin_(("ineligible", "expired")))):
        days = (o.deadline - now).days
        for lim, pr in ((1, "urgent"), (3, "urgent"), (7, "high"), (14, "normal")):
            if days <= lim:
                N.notify(s, f"deadline:{o.key}:{lim}", pr, "deadline", f"{days}d left: {o.title[:120]}", f"Deadline {o.deadline:%d %b %Y %H:%M} ({o.organisation}).", link=o.url)
                out.append({"title": o.title, "days": days}); break
    s.commit(); return out

def digest(s, now=None) -> str:
    now = now or _now(); since = now - dt.timedelta(days=1)
    acts = s.scalars(select(E.Activity).where(E.Activity.at >= since).order_by(E.Activity.at)).all()
    top = s.scalars(select(E.Opportunity).where(E.Opportunity.status.in_(("discovered", "preparing")), E.Opportunity.classification.in_(("eligible_ready", "eligible_missing_docs")))).all()
    top.sort(key=lambda o: -(o.scores or {}).get("priority", 0))
    apps = s.execute(select(M.Application.state, func.count()).group_by(M.Application.state)).all()
    lines = [f"# EVA daily digest, {now:%d %b %Y}", "", f"Good morning{', ' + KB.settings().get('greeting_name') if KB.settings().get('greeting_name') else ''}. Here is what I did in the last 24 hours.", "", "## Activity"]
    lines += [f"- {a.at:%H:%M} {a.agent}: {a.summary}" + ("" if a.ok else " (FAILED)") for a in acts] or ["- Nothing ran."]
    lines += ["", "## Best open opportunities (priority is fit and value, not a chance of selection)"]
    lines += [f"- [{o.scores.get('priority', 0)}] {o.title}, {o.organisation} ({o.country or '?'}){' - hidden gem' if o.hidden_gem else ''}{f', deadline {o.deadline:%d %b}' if o.deadline else ''}" for o in top[:10]] or ["- None passed every gate today."]
    lines += ["", "## Applications by state"] + [f"- {st}: {n}" for st, n in apps]
    md = MD.active(s)
    lines += ["", "## Autonomy", f"- Standing mandate: {'active until ' + format(md.expires_at, '%d %b %Y') if md else 'none (I prepare; you approve each submission)'}",
              f"- Emergency stop: {'ON' if P.get_setting(s, 'emergency_stop', False) else 'off'}"]
    text = "\n".join(lines); (C.outdir("digests") / f"{now:%Y-%m-%d}.md").write_text(text); return text

def export_state(s) -> dict:
    """Snapshot for the Command Centre (artifact DB sync). Contains no CV text, contact details or credentials."""
    def opp(o): return {"key": o.key, "kind": o.kind, "title": o.title, "organisation": o.organisation, "country": o.country, "url": o.url,
                        "deadline": o.deadline.isoformat() if o.deadline else None, "funding": o.funding, "classification": o.classification,
                        "scores": o.scores, "reasons": o.reasons, "industries": o.industries, "status": o.status, "hidden_gem": o.hidden_gem}
    opps = [opp(o) for o in s.scalars(select(E.Opportunity).where(E.Opportunity.classification.notin_(("ineligible",))))]
    apps = [{"id": a.id, "company": a.job.company.name, "title": a.job.title, "state": a.state, "mode": a.mode, "updated_at": a.updated_at.isoformat() if a.updated_at else None,
             "url": a.job.job_url} for a in s.scalars(select(M.Application))]
    have = {a["company"] + "|" + a["title"] for a in apps}
    apps += [{"id": f"ledger:{x.source_id[:12]}", "company": x.company, "title": x.title, "state": x.status, "mode": "restored", "updated_at": None,
              "url": x.url} for x in s.scalars(select(E.ExternalApplication).where(E.ExternalApplication.source == "eva")) if f"{x.company}|{x.title}" not in have]
    acts = [{"id": a.id, "at": a.at.isoformat(), "agent": a.agent, "action": a.action, "summary": a.summary, "ok": a.ok} for a in s.scalars(select(E.Activity).order_by(E.Activity.id.desc()).limit(200))]
    notes = [{"key": n.key, "priority": n.priority, "category": n.category, "title": n.title, "body": n.body, "link": n.link, "created_at": n.created_at.isoformat()}
             for n in s.scalars(select(E.Notification).order_by(E.Notification.id.desc()).limit(100))]
    md = MD.active(s)
    state = {"updated_at": _now().isoformat(), "emergency_stop": bool(P.get_setting(s, "emergency_stop", False)),
             "mandate": {"expires_at": md.expires_at.isoformat(), "scope": md.scope, "uses": md.uses} if md else None,
             "sources": [{"source": h.source, "last_ok": h.last_ok.isoformat() if h.last_ok else None, "failures": h.consecutive_failures, "count": h.last_count}
                         for h in s.scalars(select(E.SourceHealth))]}
    snap = {"state": state, "opportunities": opps, "applications": apps, "activity": acts, "notifications": notes}
    (C.home() / "export.json").write_text(json.dumps(snap, default=str)); return {k: len(v) if isinstance(v, list) else 1 for k, v in snap.items()}

def run(*, do_scan=True, prepare_limit=5, dry_run=False, fetch=S.http_fetch) -> dict:
    """One full cycle: discovery, classification, preparation and (optionally) dry runs. It never submits."""
    from elsewhere import db
    C.use_eva_database(); db.init_db(); s = db.session(); report = {"started": _now().isoformat(), "steps": {}}
    def step(name, fn):
        try: report["steps"][name] = fn()
        except Exception as e:  # noqa
            s.rollback(); report["steps"][name] = {"error": f"{type(e).__name__}: {e}"[:400]}
            log(s, "guardian", f"{name}_failed", f"Step {name} failed: {type(e).__name__}", ok=False, trace=traceback.format_exc()[-1500:]); s.commit()
    if P.get_setting(s, "emergency_stop", False):
        log(s, "guardian", "halted", "Emergency stop is ON: discovery only, nothing prepared or submitted"); prepare_limit = 0
    step("bootstrap", lambda: KB.bootstrap(s))
    step("history", lambda: history.import_tsenta(s) if C.private("tsenta_applications.json").exists() else {"skipped": "no export"})
    cand = KB.candidate(s); s.commit()
    if do_scan: step("scan", lambda: scan(s, fetch))
    step("classify", lambda: classify_jobs(s, cand))
    if prepare_limit: step("prepare", lambda: prepare_top(s, cand, prepare_limit))
    if prepare_limit and dry_run: step("dry_run", lambda: dry_runs(s))
    step("academic", lambda: academic(s))
    step("deadlines", lambda: deadlines(s))
    step("digest", lambda: digest(s)[:200])
    step("push", lambda: N.push_outbox(s)); s.commit()
    step("export", lambda: export_state(s))
    report["finished"] = _now().isoformat(); (C.outdir("checkpoints") / "last_cycle.json").write_text(json.dumps(report, default=str, indent=1))
    s.close(); return report
