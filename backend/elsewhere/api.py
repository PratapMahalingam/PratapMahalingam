from __future__ import annotations
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import select, func
from . import models as M, services as S, policy as P
from .db import init_db, session

app = FastAPI(title="Elsewhere AI", version="0.1.0")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"], allow_methods=["*"], allow_headers=["*"])
init_db()

def job_dict(j: M.Job, m: M.Match | None = None):
    v = j.visa
    return {"id": j.id, "company": j.company.name, "title": j.title, "location": j.location, "country": j.country, "remote": j.remote,
            "posted_at": j.posted_at, "salary": j.salary_text, "url": j.job_url, "apply_url": j.apply_url, "status": j.status,
            "visa": {"class": v.visa_class, "relocation": v.relocation_class, "evidence": v.evidence, "confidence": v.confidence, "verified_at": v.verified_at} if v else None,
            "match": {"eligible": m.eligible, "score": m.score, **{k: m.detail.get(k) for k in ("gate_failures", "matching_qualifications", "reasons_to_apply", "reasons_to_avoid", "application_difficulty", "components")}} if m else None}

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
def jobs(eligible: bool | None = True, limit: int = 50, q: str | None = None, visa: str | None = None):
    with session() as s:
        c = S.seed_candidate(s)
        stmt = select(M.Job, M.Match).join(M.Match, (M.Match.job_id == M.Job.id) & (M.Match.candidate_id == c.id), isouter=eligible is None)
        if eligible is not None: stmt = stmt.where(M.Match.eligible == eligible)
        if q: stmt = stmt.where(M.Job.title.ilike(f"%{q}%"))
        if visa: stmt = stmt.join(M.VisaAssessment, M.VisaAssessment.job_id == M.Job.id).where(M.VisaAssessment.visa_class == visa)
        rows = s.execute(stmt.order_by(M.Match.score.desc().nullslast()).limit(limit)).all()
        return [job_dict(j, m) for j, m in rows]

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

@app.post("/api/applications/{aid}/approve")
def approve(aid: int):
    with session() as s: a = S.approve(s, aid, "user"); s.commit(); return {"id": a.id, "state": a.state}

@app.post("/api/applications/{aid}/authorize")
def authorize(aid: int):
    with session() as s: d = P.authorize_submission(s, aid, "user"); s.commit(); return {"allowed": d.allowed, "reasons": d.reasons}

@app.get("/api/applications/{aid}/receipt")
def receipt(aid: int):
    with session() as s:
        r = s.scalar(select(M.Receipt).where(M.Receipt.application_id == aid))
        if not r: raise HTTPException(404, "no receipt: application has no confirmed submission")
        return {"payload": r.payload, "confirmation_text": r.confirmation_text, "reference": r.confirmation_reference, "created_at": r.created_at}

@app.post("/api/emergency-stop/{on}")
def stop(on: bool):
    with session() as s: S.pause_all(s, on, "api"); s.commit(); return {"emergency_stop": on}
