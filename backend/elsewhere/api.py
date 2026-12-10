from __future__ import annotations
from fastapi import FastAPI, HTTPException, Depends, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import select, func
from . import models as M, services as S, policy as P
from .db import init_db, session

from . import auth as AU, vault as VT, datarights as DR
ORIGINS = ["http://localhost:3000", "http://127.0.0.1:3000"]
PUBLIC = {"/api/health", "/api/auth/login", "/api/auth/setup"}
COOKIE = "els_session"

def authenticate(request: Request):
    """Central gate: every route except PUBLIC needs a valid session cookie or Bearer token with the scope the route needs."""
    path = request.url.path
    if path in PUBLIC or not path.startswith("/api"): return
    auth = request.headers.get("authorization", ""); cookie = request.cookies.get(COOKIE)
    raw = auth[7:] if auth.lower().startswith("bearer ") else cookie
    with session() as s:
        p = AU.resolve(s, raw); s.commit()
        if p is None: raise HTTPException(401, "authentication required")
        safe = request.method in ("GET", "HEAD", "OPTIONS")
        need = "approve" if path.endswith("/approve") else "read" if safe else "write"
        if need not in p.scopes: raise HTTPException(403, f"missing scope: {need}")
        if not safe and raw is cookie and cookie and not auth:        # CSRF: cookie-authenticated writes need a custom header + trusted origin
            if request.headers.get("x-requested-with") != "elsewhere": raise HTTPException(403, "missing CSRF header")
            o = request.headers.get("origin")
            if o and o not in ORIGINS and not o.startswith("http://testserver"): raise HTTPException(403, "origin not allowed")
        request.state.principal = (p.user.id, p.kind)

app = FastAPI(title="Elsewhere AI", version="0.1.0", dependencies=[Depends(authenticate)])
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_origin_regex=r"chrome-extension://[a-p]{32}", allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
init_db()

def job_dict(j: M.Job, m: M.Match | None = None):
    v = j.visa
    return {"id": j.id, "company": j.company.name, "title": j.title, "location": j.location, "country": j.country, "remote": j.remote,
            "posted_at": j.posted_at, "salary": j.salary_text, "url": j.job_url, "apply_url": j.apply_url, "status": j.status,
            "visa": {"class": v.visa_class, "relocation": v.relocation_class, "evidence": v.evidence, "confidence": v.confidence, "verified_at": v.verified_at} if v else None,
            "match": {"eligible": m.eligible, "score": m.score, **{k: m.detail.get(k) for k in ("tier", "gate_failures", "matching_qualifications", "reasons_to_apply", "reasons_to_avoid", "application_difficulty", "components")}} if m else None}

@app.get("/api/health")
def health(): return {"ok": True}

@app.get("/api/overview")
def overview():
    with session() as s:
        return {"companies_verified": s.scalar(select(func.count()).select_from(M.Company).where(M.Company.verified)),
                "companies_failed": s.scalar(select(func.count()).select_from(M.Company).where(M.Company.adapter_healthy == False)),  # noqa
                "jobs": s.scalar(select(func.count()).select_from(M.Job).where(M.Job.status == "discovered")),
                "eligible_matches": s.scalar(select(func.count()).select_from(M.Match).where(M.Match.eligible)),
                "applications": s.scalar(select(func.count()).select_from(M.Application)),
                "emergency_stop": P.get_setting(s, "emergency_stop", False), "cv_imported": (S.seed_candidate(s)).cv_imported}

@app.get("/api/jobs")
def jobs(eligible: bool | None = True, limit: int = 50, q: str | None = None, visa: str | None = None, tier: str | None = None):
    with session() as s:
        c = S.seed_candidate(s)
        stmt = select(M.Job, M.Match).join(M.Match, (M.Match.job_id == M.Job.id) & (M.Match.candidate_id == c.id), isouter=eligible is None)
        if eligible is not None: stmt = stmt.where(M.Match.eligible == eligible)
        if q: stmt = stmt.where(M.Job.title.ilike(f"%{q}%"))
        if visa: stmt = stmt.join(M.VisaAssessment, M.VisaAssessment.job_id == M.Job.id).where(M.VisaAssessment.visa_class == visa)
        rows = s.execute(stmt.order_by(M.Match.score.desc().nullslast()).limit(5000 if tier else limit)).all()
        if tier: rows = [(j, m) for j, m in rows if m and m.detail.get("tier") == tier][:limit]
        return [job_dict(j, m) for j, m in rows]

@app.get("/api/diagnose")
def diagnose():
    with session() as s: return S.diagnose(s, S.seed_candidate(s))

@app.get("/api/companies")
def companies():
    with session() as s:
        return [{"id": c.id, "name": c.name, "ats": c.ats, "board": c.board_id, "verified": c.verified, "last_successful_scan": c.last_successful_scan,
                 "active_vacancies": c.active_vacancy_count, "healthy": c.adapter_healthy, "error": c.last_scan_error} for c in s.scalars(select(M.Company))]

class Prep(BaseModel): job_id: int
@app.post("/api/applications")
def prepare(b: Prep):
    with session() as s:
        j = s.get(M.Job, b.job_id)
        if not j: raise HTTPException(404, "job not found")
        a = S.create_application(s, S.seed_candidate(s), j); s.commit(); return {"id": a.id, "state": a.state}

@app.get("/api/applications")
def applications():
    with session() as s:
        return [{"id": a.id, "state": a.state, "mode": a.mode, "approved": a.approved_by_user, "company": a.job.company.name, "title": a.job.title, "url": a.job.job_url}
                for a in s.scalars(select(M.Application).order_by(M.Application.id.desc()))]

class PacketIn(BaseModel):
    form_url: str; resume_sha256: str; answers: dict = {}

@app.post("/api/applications/{aid}/packet")
def packet(aid: int, b: PacketIn):
    """Compute the exact payload (and its hash) that an approval would bind. Read-only; approving still needs the password."""
    from . import approvals as AP
    with session() as s:
        a = s.get(M.Application, aid)
        if not a: raise HTTPException(404, "application not found")
        pk = AP.build_packet(s, a, form_url=b.form_url, resume_sha256=b.resume_sha256, answers=b.answers); return {"packet": pk, "packet_hash": AP.packet_hash(pk)}

class ApproveIn(PacketIn):
    packet_hash: str; password: str

@app.post("/api/applications/{aid}/approve")
def approve(aid: int, b: ApproveIn, request: Request):
    """Approve ONE exact payload. Only the owner's interactive browser session may call this (never an API token, even if it somehow carried a scope)
    and the owner's password must be re-entered. The approval is bound to employer + vacancy + payload hash, expires, and is single-use."""
    uid, kind = request.state.principal
    if kind != "session": raise HTTPException(403, "approvals need the owner's interactive session; API tokens can never approve")
    with session() as s:
        try: a = S.approve(s, aid, user_id=uid, password=b.password, form_url=b.form_url, resume_sha256=b.resume_sha256, answers=b.answers, packet_hash=b.packet_hash)
        except PermissionError as e: raise HTTPException(403, str(e))
        except LookupError as e: raise HTTPException(404, str(e))
        except ValueError as e: raise HTTPException(409, str(e))
        s.commit(); return {"id": a.id, "state": a.state, "approved": a.approved_by_user}

@app.post("/api/applications/{aid}/revoke-approval")
def revoke_approval(aid: int, request: Request):
    from . import approvals as AP
    uid, kind = request.state.principal
    with session() as s: n = AP.revoke(s, aid, f"user:{uid}:{kind}"); s.commit(); return {"revoked": n}

@app.post("/api/applications/{aid}/authorize")
def authorize(aid: int, b: PacketIn | None = None):
    """Report whether policy would allow submission now. Never submits and never consumes an approval."""
    from . import approvals as AP
    with session() as s:
        a = s.get(M.Application, aid); ph = None
        if a and b: ph = AP.packet_hash(AP.build_packet(s, a, form_url=b.form_url, resume_sha256=b.resume_sha256, answers=b.answers))
        d = P.authorize_submission(s, aid, "user", packet_hash=ph); s.commit(); return {"allowed": d.allowed, "reasons": d.reasons}

@app.get("/api/applications/{aid}/receipt")
def receipt(aid: int):
    with session() as s:
        r = s.scalar(select(M.Receipt).where(M.Receipt.application_id == aid))
        if not r: raise HTTPException(404, "no receipt: application has no confirmed submission")
        return {"payload": r.payload, "confirmation_text": r.confirmation_text, "reference": r.confirmation_reference, "created_at": r.created_at}

@app.post("/api/emergency-stop/{on}")
def stop(on: bool):
    with session() as s: S.pause_all(s, on, "api"); s.commit(); return {"emergency_stop": on}

# ---- profile / CV / tailoring ----
from fastapi import Request
from . import profile as PR, documents as D, answers as A

@app.post("/api/cv")
async def upload_cv(request: Request, filename: str):
    data = await request.body()
    if len(data) > 10_000_000: raise HTTPException(413, "CV larger than 10 MB")
    from . import cv as CV
    try: text = CV.extract_text(data, filename)
    except ValueError as e: raise HTTPException(400, str(e))
    with session() as s:
        c = S.seed_candidate(s)
        try: p = PR.import_cv(s, c, text=text, filename=filename)
        except ValueError as e: raise HTTPException(400, str(e))
        s.commit(); return {"confirmed": False, "warnings": p["parse_warnings"], "counts": {k: len(p[k]) for k in ("education", "experience", "projects", "skills")}}

@app.get("/api/profile")
def get_profile():
    with session() as s:
        r = PR.get_profile_row(s, S.seed_candidate(s))
        return {"imported": bool(r), "confirmed": bool(r and r.confirmed), "profile": {k: v for k, v in r.data.items() if k != "evidence"} if r else None}

@app.post("/api/profile/confirm")
def confirm_profile():
    with session() as s:
        try: PR.confirm_profile(s, S.seed_candidate(s))
        except ValueError as e: raise HTTPException(400, str(e))
        s.commit(); return {"confirmed": True}

class WorkAuth(BaseModel):
    country: str; authorised: bool; requires_sponsorship: bool; basis: str | None = None; visa_type: str | None = None
@app.put("/api/profile/work-authorisation")
def work_auth(b: WorkAuth):
    with session() as s:
        PR.set_work_authorisation(s, S.seed_candidate(s), b.country, authorised=b.authorised, requires_sponsorship=b.requires_sponsorship, basis=b.basis, visa_type=b.visa_type); s.commit(); return {"ok": True}

class Tailor(BaseModel): mode: str = "conservative"
@app.post("/api/jobs/{job_id}/tailor")
def tailor(job_id: int, b: Tailor):
    with session() as s:
        j = s.get(M.Job, job_id)
        if not j: raise HTTPException(404, "job not found")
        try: r = D.tailor_for_job(s, S.seed_candidate(s), j, b.mode)
        except PermissionError as e: raise HTTPException(409, str(e))
        except ValueError as e: raise HTTPException(400, str(e))
        s.commit(); return {"document_ids": r["document_ids"], "resume": r["resume"]["markdown"], "changes": r["resume"]["changes"], "diff": r["diff"], "cover_letter": r["cover_letter"]["markdown"], "llm_used": r["resume"]["llm_used"]}

@app.get("/api/jobs/{job_id}/interview-prep")
def interview_prep(job_id: int):
    from . import interview as IV
    with session() as s:
        j = s.get(M.Job, job_id)
        if not j: raise HTTPException(404, "job not found")
        try: return IV.prep_pack(s, S.seed_candidate(s), j)
        except ValueError as e: raise HTTPException(409, str(e))

class Q(BaseModel): question: str
@app.post("/api/jobs/{job_id}/answer")
def answer(job_id: int, b: Q):
    with session() as s:
        j = s.get(M.Job, job_id)
        if not j: raise HTTPException(404, "job not found")
        try: return D.answer_for_job(s, S.seed_candidate(s), j, b.question)
        except PermissionError as e: raise HTTPException(409, str(e))

# ---- auth, vault, data rights ----
class Creds(BaseModel): email: str; password: str
@app.post("/api/auth/setup")
def setup(b: Creds, response: Response):
    with session() as s:
        if s.scalar(select(func.count()).select_from(M.User)): raise HTTPException(403, "already set up")
        try: AU.create_user(s, b.email, b.password, "owner")
        except ValueError as e: raise HTTPException(400, str(e))
        s.commit()
    return login(b, response, Request({"type": "http", "headers": []}))

@app.post("/api/auth/login")
def login(b: Creds, response: Response, request: Request):
    with session() as s:
        tok = AU.login(s, b.email, b.password, request.headers.get("user-agent")); s.commit()
    if not tok: raise HTTPException(401, "invalid credentials or account temporarily locked")
    response.set_cookie(COOKIE, tok, httponly=True, samesite="strict", secure=False, max_age=7 * 86400, path="/")   # set secure=True behind TLS
    return {"ok": True}

@app.post("/api/auth/logout")
def logout(request: Request, response: Response):
    with session() as s: AU.logout(s, request.cookies.get(COOKIE) or ""); s.commit()
    response.delete_cookie(COOKIE); return {"ok": True}

@app.get("/api/auth/me")
def me(request: Request):
    uid, kind = request.state.principal
    with session() as s: u = s.get(M.User, uid); return {"email": u.email, "role": u.role, "via": kind}

@app.post("/api/auth/sign-out-everywhere")
def signout_all(request: Request):
    with session() as s: AU.sign_out_everywhere(s, request.state.principal[0]); s.commit(); return {"ok": True}

class NewToken(BaseModel): name: str; kind: str; scopes: list[str]
@app.post("/api/tokens")
def new_token(b: NewToken, request: Request):
    uid, kind = request.state.principal
    if kind != "session": raise HTTPException(403, "tokens can only be created from an interactive session")
    with session() as s:
        try: raw = AU.create_token(s, s.get(M.User, uid), b.name, b.kind, b.scopes)
        except ValueError as e: raise HTTPException(400, str(e))
        s.commit(); return {"token": raw, "note": "shown once; store it securely"}

class Cred(BaseModel): label: str; host: str; username: str; password: str
@app.post("/api/credentials")
def add_cred(b: Cred):
    with session() as s:
        try: c = VT.store(s, b.label, b.host, b.username, b.password)
        except RuntimeError as e: raise HTTPException(503, str(e))
        s.commit(); return {"id": c.id, "host": c.host}   # the secret is never returned

@app.get("/api/credentials")
def list_creds():
    with session() as s: return VT.list_metadata(s)

@app.delete("/api/credentials/{cid}")
def del_cred(cid: int):
    with session() as s: VT.delete(s, cid); s.commit(); return {"ok": True}

@app.get("/api/export")
def export(): 
    with session() as s: return DR.export_all(s)

class Wipe(BaseModel): confirm: str
@app.post("/api/data/delete")
def wipe(b: Wipe):
    if b.confirm != "DELETE MY DATA": raise HTTPException(400, 'send {"confirm": "DELETE MY DATA"}')
    with session() as s: n = DR.delete_candidate_data(s); s.commit(); return {"deleted": n}

@app.get("/api/insights")
def insights():
    from . import insights as IN
    with session() as s:
        c = S.seed_candidate(s); return {"funnel": IN.funnel(s, c.id), "skills": IN.skill_gaps(s, c.id)}

@app.get("/api/costs")
def costs():
    import os, pathlib
    from . import ai as AI
    from .db import database_url
    with session() as s:
        toks, usd = AI.spent_today(s)
        total_tok = s.scalar(select(func.coalesce(func.sum(M.AiUsage.tokens_in + M.AiUsage.tokens_out), 0))); calls = s.scalar(select(func.count()).select_from(M.AiUsage))
        unpriced = s.scalar(select(func.count()).select_from(M.AiUsage).where(M.AiUsage.cost_usd.is_(None)))
        runs = s.scalar(select(func.count()).select_from(M.AuditLog).where(M.AuditLog.action == "outcome_recorded"))
        sched = s.scalar(select(func.count()).select_from(M.ScheduledRun))
    url = database_url(); dbsz = os.path.getsize(url[10:]) if url.startswith("sqlite:///") and os.path.exists(url[10:]) else None
    data = pathlib.Path("data"); ds = sum(f.stat().st_size for f in data.rglob("*") if f.is_file()) if data.exists() else 0
    return {"ai": {"provider": os.environ.get("AI_PROVIDER", "none"), "calls": calls, "tokens_total": total_tok, "tokens_today": toks, "usd_today": usd, "calls_without_price": unpriced,
                   "daily_budget_usd": os.environ.get("AI_DAILY_BUDGET_USD"), "prices_configured": AI._prices() is not None,
                   "note": "token counts are length-based estimates; USD uses ONLY prices you set in AI_PRICE_IN_PER_M / AI_PRICE_OUT_PER_M"},
            "browser": {"application_runs_recorded": runs, "scheduled_runs": sched}, "storage": {"database_bytes": dbsz, "data_dir_bytes": ds},
            "infrastructure": {"monthly_usd": float(os.environ["INFRA_MONTHLY_USD"]) if os.environ.get("INFRA_MONTHLY_USD") else None, "note": "user-supplied; local hosting is not assumed to be free of electricity/hardware cost"}}

class Chat(BaseModel): message: str
@app.post("/api/assistant")
def assistant_chat(b: Chat):
    from . import assistant as AS
    with session() as s: r = AS.handle(s, S.seed_candidate(s), b.message); s.commit(); return r

class ImportReq(BaseModel): url: str; page: dict | None = None
@app.post("/api/import-url")
def import_url(b: ImportReq):
    from . import importer as IM
    with session() as s:
        r = IM.import_url(s, S.seed_candidate(s), b.url, b.page); s.commit(); return r
