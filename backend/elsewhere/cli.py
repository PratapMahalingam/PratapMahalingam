from __future__ import annotations
import json, typer
from sqlalchemy import select
from . import models as M, services as S, policy as P, registry
from .db import init_db, session

app = typer.Typer(help="Elsewhere AI command line. Same services as the API and MCP server.")
def _s(): init_db(); return session()
def out(x): typer.echo(json.dumps(x, indent=2, default=str))

@app.command()
def init():
    """Create the database and the candidate record."""
    s = _s(); c = S.seed_candidate(s); s.commit(); out({"candidate": c.name, "cv_imported": c.cv_imported})

@app.command("seed-registry")
def seed_registry():
    """Probe candidate boards live; register only those that return jobs."""
    s = _s(); r = registry.probe_and_register(s); out({"registered": len(r["registered"]), "failed": len(r["failed"])})

@app.command("add-company")
def add_company(name: str, url: str):
    """Add a company from any Greenhouse/Lever/Ashby board URL; verified only after a successful scan."""
    from .adapters import detect_ats
    ats, board = detect_ats(url)
    if not ats: raise typer.Exit(out({"error": "ATS not recognised; manual import only"}) or 1)
    s = _s(); c = S.add_company(s, name, ats, board, method="url-import"); r = S.scan_company(s, c); s.commit(); out(r)

@app.command()
def scan(all_: bool = typer.Option(True, "--all")):
    """Scan every registered company once."""
    s = _s(); res = {}
    for c in s.scalars(select(M.Company)): res[f"{c.ats}:{c.board_id}"] = S.scan_company(s, c); s.commit()
    out(res)

@app.command()
def match():
    s = _s(); c = S.seed_candidate(s); r = S.run_matching(s, c); s.commit(); out(r)

@app.command()
def jobs(eligible: bool = True, limit: int = 20):
    """List matched jobs with their visa evidence."""
    s = _s(); c = S.seed_candidate(s); rows = []
    q = select(M.Match).where(M.Match.candidate_id == c.id, M.Match.eligible == eligible).order_by(M.Match.score.desc().nullslast()).limit(limit)
    for m in s.scalars(q):
        j = s.get(M.Job, m.job_id)
        rows.append({"job_id": j.id, "company": j.company.name, "title": j.title, "country": j.country, "posted": j.posted_at, "score": m.score,
                     "visa": j.visa.visa_class, "relocation": j.visa.relocation_class, "evidence": j.visa.evidence[:1], "url": j.job_url,
                     "gate_failures": m.detail.get("gate_failures")})
    out(rows)

@app.command()
def stats():
    s = _s(); out({"companies_verified": s.query(M.Company).filter_by(verified=True).count(), "jobs": s.query(M.Job).count(),
                   "eligible_matches": s.query(M.Match).filter_by(eligible=True).count(), "applications": s.query(M.Application).count()})

@app.command()
def prepare(job_id: int):
    """Shortlist a job for review-mode application."""
    s = _s(); c = S.seed_candidate(s); a = S.create_application(s, c, s.get(M.Job, job_id)); s.commit(); out({"application_id": a.id, "state": a.state})

@app.command()
def approve(application_id: int):
    s = _s(); a = S.approve(s, application_id); s.commit(); out({"application_id": a.id, "state": a.state, "approved": a.approved_by_user})

@app.command()
def authorize(application_id: int, actor: str = "user"):
    s = _s(); d = P.authorize_submission(s, application_id, actor); s.commit(); out({"allowed": d.allowed, "reasons": d.reasons})

@app.command()
def pause(on: bool = True):
    """Emergency stop for all automation and submissions."""
    s = _s(); S.pause_all(s, on, actor="cli"); s.commit(); out({"emergency_stop": on})

@app.command()
def serve(port: int = 8000):
    import uvicorn; uvicorn.run("elsewhere.api:app", host="127.0.0.1", port=port)

@app.command()
def mcp():
    from .mcp_server import main; main()

if __name__ == "__main__": app()
