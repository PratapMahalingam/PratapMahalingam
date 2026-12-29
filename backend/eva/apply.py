"""EVA Apply: prepare -> plan answers -> (dry run) -> authorised submission -> confirmation capture.

Every step is deterministic and recorded. Submission goes only through policy.authorize_submission (per-item approval, or an
owner-signed mandate for autonomous runs). Unanswerable required questions pause THAT application only; others continue.
"""
from __future__ import annotations
import re
from sqlalchemy import select
from elsewhere import models as M, services as S, profile as PR, answers as A, policy as P
from elsewhere.browser_agent import norm_label
from . import forge, history, config as C, models as E, kb as KB

GH_QUESTIONS = "https://boards-api.greenhouse.io/v1/boards/{board}/jobs/{jid}?questions=true"
STD = {"first_name": "first_name", "last_name": "last_name", "email": "email", "phone": "phone"}

def form_url(job: M.Job) -> str | None:
    c = job.company; ext = job.canonical_key.split(":", 2)[2]
    if c.ats == "greenhouse": return f"https://job-boards.greenhouse.io/{c.board_id}/jobs/{ext}"
    if c.ats == "lever": return (job.apply_url or job.job_url).rstrip("/") + ("/apply" if not (job.apply_url or "").endswith("/apply") else "")
    if c.ats == "ashby": return (job.apply_url or job.job_url).rstrip("/") + "/application"
    return job.apply_url or job.job_url

def plan_answers(s, cand: M.Candidate, job: M.Job, fetch=S.http_fetch) -> dict:
    """Map every required question to a truthful answer from the confirmed profile, or list it as unresolved."""
    prof = PR.require_confirmed(s, cand); bank = prof.get("answer_bank", {}); answers, unresolved, plan = {}, [], []
    for k, v in STD.items():
        if bank.get(v): answers[k] = bank[v]["value"]
    links = prof["personal"]["links"]
    for k in ("linkedin", "github", "portfolio"):
        if links.get(k): answers[k] = links[k]
    questions = []
    # the owner's own answers to this employer's questions (kb.json owner_settings.label_answers[<company key>][<normalised label>])
    owner = (KB.settings().get("label_answers") or {}).get(history.company_key(job.company.name), {})
    if job.company.ats == "greenhouse":
        try:
            data = fetch(GH_QUESTIONS.format(board=job.company.board_id, jid=job.canonical_key.split(":", 2)[2]))
            questions = data.get("questions", []) if isinstance(data, dict) else []
        except Exception as e:  # noqa
            plan.append({"warning": f"could not read the employer's question list: {type(e).__name__}"})
    for q in questions:
        label = re.sub(r"<[^>]+>", " ", q.get("label", "")).strip(); req = bool(q.get("required"))
        fields = q.get("fields") or []; fname = fields[0].get("name") if fields else ""
        if fname in ("first_name", "last_name", "email", "phone", "resume", "resume_text", "cover_letter", "cover_letter_text"): continue
        r = A.answer_question(label, prof, country=job.country)
        val = r.get("answer")
        mine = owner.get(norm_label(label))
        if mine is not None: val, r = mine, {**r, "status": "answered", "source": "owner (this employer)", "category": r.get("category")}   # owner's own answer wins
        opts = [v.get("label") for f in fields for v in (f.get("values") or [])]
        if val is not None and opts:   # select boxes: the answer must be one of the employer's options, matched exactly
            v = str(val).strip().lower()
            exact = [o for o in opts if o and o.strip().lower() == v]
            word = [o for o in opts if o and re.match(rf"{re.escape(v)}\b(?![\s-]*(?:t\b|ne\b|applicable))", o.strip().lower())]
            lead = [o for o in opts if o and re.match(rf"{re.escape(o.strip().lower())}\b", v) and o.strip().lower() in ("yes", "no")]   # "Yes, I am willing..." -> "Yes"
            val = exact[0] if len(exact) == 1 else word[0] if not exact and len(word) == 1 else lead[0] if not exact and not word and len(lead) == 1 else None   # ambiguous or no match: owner
        entry = {"label": label, "required": req, "category": r["category"], "status": "answered" if val is not None else r["status"], "source": r.get("source"), "reason": r.get("reason")}
        if val is not None: answers["label:" + norm_label(label)] = val; entry["answer"] = val
        elif req: unresolved.append(entry)
        plan.append(entry)
    return {"answers": answers, "unresolved": unresolved, "questions": plan, "form_url": form_url(job)}

def prepare(s, cand: M.Candidate, job: M.Job, mode: str = "review", fetch=S.http_fetch) -> dict:
    """Duplicate checks -> application row -> verified documents -> answer plan. Never submits."""
    prior = history.already_applied(s, job.company.name, job.title, job.country, job.location, job.job_url)
    if prior: return {"state": "duplicate", "reason": f"already applied via {prior.source} on {prior.applied_at:%d %b %Y}" if prior.applied_at else f"already applied via {prior.source}"}
    if P.get_setting(s, "emergency_stop", False): return {"state": "stopped", "reason": "emergency stop is active"}
    a = S.create_application(s, cand, job, mode=mode)
    if a.state not in ("shortlisted", "preparing", "awaiting_review", "needs_user_input"): return {"state": a.state, "application_id": a.id, "reason": "already in progress"}
    pkg = forge.job_package(s, cand, job)
    plan = plan_answers(s, cand, job, fetch)
    a.state = "needs_user_input" if plan["unresolved"] else "awaiting_review"
    a.notes = f"documents: {pkg['dir']}"
    P.audit(s, "eva-apply", "application_prepared", application_id=a.id, unresolved=len(plan["unresolved"]), docs=pkg["dir"])
    return {"state": a.state, "application_id": a.id, "documents": pkg, "plan": plan}

def execute(s, application_id: int, *, dry_run: bool = True, actor: str = "eva-apply", headless: bool = True) -> dict:
    """Run the browser on the official form. dry_run stops before the final click. A real run needs an approval or a covering mandate."""
    from elsewhere.browser_agent import run_application
    a = s.get(M.Application, application_id); cand = s.get(M.Candidate, a.candidate_id); job = a.job
    if P.get_setting(s, "emergency_stop", False): return {"state": "stopped", "reason": "emergency stop is active"}
    plan = plan_answers(s, cand, job)
    if plan["unresolved"] and not dry_run: return {"state": "needs_user_input", "questions": plan["unresolved"]}   # a dry run still fills what it can
    docs = C.home() / "documents" / (a.notes or "").replace("documents: ", "")
    resume, cl = docs / "cv.pdf", docs / "cover_letter.pdf"
    if not resume.exists(): return {"state": "error", "reason": "tailored CV missing; run prepare first"}
    if not dry_run: a.mode = "autonomous" if actor in ("eva-apply", "autonomous", "scheduler") else a.mode; s.commit()
    r = run_application(a.id, plan["form_url"], plan["answers"], str(resume), cover_letter_path=str(cl) if cl.exists() else None,
                        checkpoint_dir=str(C.outdir("checkpoints")), screenshot_dir=str(C.outdir("screenshots")), headless=headless, dry_run=dry_run, actor=actor)
    P.audit(s, actor, "application_executed", application_id=a.id, dry_run=dry_run, state=r["state"]); s.commit()
    return r
