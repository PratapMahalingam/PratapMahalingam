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
def diagnose():
    """Why are so few jobs eligible? Gate-by-gate funnel for the current data."""
    s = _s(); out(S.diagnose(s, S.seed_candidate(s)))

@app.command()
def jobs(eligible: bool = True, limit: int = 20, tier: str = typer.Option(None, help="eligible | verify_visa | relocation_only | unconfirmed")):
    """List matched jobs with their visa evidence."""
    s = _s(); c = S.seed_candidate(s); rows = []
    q = select(M.Match).where(M.Match.candidate_id == c.id, M.Match.eligible == eligible).order_by(M.Match.score.desc().nullslast())
    cands = [m for m in s.scalars(q.limit(5000 if tier else limit)) if not tier or m.detail.get("tier") == tier][:limit] if tier else s.scalars(q.limit(limit))
    for m in cands:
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
def approve(application_id: int, form_url: str, resume_file: str, answers_file: str = typer.Option(None, help="JSON file of answers; omit for none"), email: str = typer.Option(..., prompt=True)):
    """Approve ONE exact submission payload. Interactive terminal only; asks for the owner's password (never read from env or args)."""
    import sys, json as _json
    from . import approvals as AP, auth as AU
    if not (sys.stdin.isatty() and sys.stdout.isatty()):
        typer.echo("refused: approval requires an interactive terminal and the owner's password (agents and scripts cannot approve)", err=True); raise typer.Exit(2)
    answers = _json.load(open(answers_file)) if answers_file else {}
    s = _s(); a = s.get(M.Application, application_id)
    if not a: typer.echo("application not found", err=True); raise typer.Exit(1)
    pk = AP.build_packet(s, a, form_url=form_url, resume_sha256=AP.file_sha256(resume_file), answers=answers); h = AP.packet_hash(pk)
    typer.echo(f"\nEmployer : {pk['employer']}\nVacancy  : {pk['title']}  ({pk['job_url']})\nForm URL : {pk['form_url']}\nRésumé   : sha256 {pk['resume_sha256'][:16]}…\nAnswers  : {', '.join(pk['answers']) or '(none)'}\nPayload  : {h}\n")
    typer.confirm("Approve submitting exactly this?", abort=True)
    pw = typer.prompt("Owner password", hide_input=True)
    u = s.scalar(__import__("sqlalchemy").select(M.User).where(M.User.email == email.strip().lower()))
    if not u: typer.echo("unknown owner", err=True); raise typer.Exit(1)
    try: S.approve(s, application_id, user_id=u.id, password=pw, form_url=form_url, resume_sha256=pk["resume_sha256"], answers=answers, packet_hash=h); s.commit()
    except (PermissionError, ValueError) as e: s.commit(); typer.echo(f"refused: {e}", err=True); raise typer.Exit(1)
    out({"application_id": application_id, "approved": True, "payload_hash": h, "expires_in_hours": 24})

@app.command()
def authorize(application_id: int):
    """Report whether policy would currently allow submission (never submits, never consumes an approval)."""
    s = _s(); d = P.authorize_submission(s, application_id, "cli"); s.commit(); out({"allowed": d.allowed, "reasons": d.reasons})

@app.command()
def pause(on: bool = True):
    """Emergency stop for all automation and submissions."""
    s = _s(); S.pause_all(s, on, actor="cli"); s.commit(); out({"emergency_stop": on})

cv_app = typer.Typer(help="CV import, profile, tailoring")
app.add_typer(cv_app, name="cv")

@cv_app.command("import")
def cv_import(path: str):
    """Parse a PDF/DOCX/TXT CV into a draft profile (review it, then run `cv confirm`)."""
    from . import profile as PR
    s = _s(); c = S.seed_candidate(s); p = PR.import_cv(s, c, path); s.commit()
    out({"name": p["personal"]["name"], "sections": p["sections_found"], "education": len(p["education"]), "experience": len(p["experience"]),
         "projects": len(p["projects"]), "skills": len(p["skills"]), "evidence_items": len(p["evidence"]), "warnings": p["parse_warnings"], "confirmed": False})

@cv_app.command("show")
def cv_show():
    from . import profile as PR
    s = _s(); c = S.seed_candidate(s); r = PR.get_profile_row(s, c)
    out({"confirmed": r.confirmed, **{k: v for k, v in r.data.items() if k != "evidence"}} if r else {"error": "no profile; run `elsewhere cv import <file>`"})

@cv_app.command("confirm")
def cv_confirm():
    """Confirm the parsed CV content is accurate. Required before tailoring."""
    from . import profile as PR
    s = _s(); c = S.seed_candidate(s); PR.confirm_profile(s, c); s.commit(); out({"confirmed": True})

@cv_app.command("work-auth")
def cv_work_auth(country: str, authorised: bool = typer.Option(..., "--authorised/--not-authorised"), sponsorship: bool = typer.Option(..., "--needs-sponsorship/--no-sponsorship"),
                 basis: str = typer.Option(None), visa_type: str = typer.Option(None)):
    """Record YOUR work-authorisation status for a country. Never inferred by the system."""
    from . import profile as PR
    s = _s(); c = S.seed_candidate(s); PR.set_work_authorisation(s, c, country, authorised=authorised, requires_sponsorship=sponsorship, basis=basis, visa_type=visa_type); s.commit()
    out({"country": country, "authorised": authorised, "requires_sponsorship": sponsorship})

@cv_app.command("tailor")
def cv_tailor(job_id: int, mode: str = "conservative", save_docx: str = typer.Option(None, help="write the résumé as DOCX to this path")):
    from . import documents as D, tailor as T
    s = _s(); c = S.seed_candidate(s); r = D.tailor_for_job(s, c, s.get(M.Job, job_id), mode); s.commit()
    if save_docx: open(save_docx, "wb").write(T.render_docx(r["resume"]["markdown"]))
    out({"document_ids": r["document_ids"], "changes": r["resume"]["changes"], "llm_used": r["resume"]["llm_used"], "warnings": r["resume"]["warnings"],
         "diff": r["diff"]["unified"][:3000], "resume": r["resume"]["markdown"], "cover_letter": r["cover_letter"]["markdown"]})

@cv_app.command("answer")
def cv_answer(job_id: int, question: str):
    from . import documents as D
    s = _s(); c = S.seed_candidate(s); out(D.answer_for_job(s, c, s.get(M.Job, job_id), question))

user_app = typer.Typer(help="Users and API tokens"); app.add_typer(user_app, name="user")

@user_app.command("create")
def user_create(email: str, password: str = typer.Option(..., prompt=True, hide_input=True, confirmation_prompt=True), role: str = "owner"):
    from . import auth as AU
    s = _s(); u = AU.create_user(s, email, password, role); s.commit(); out({"user_id": u.id, "role": u.role})

@user_app.command("token")
def user_token(email: str, name: str, kind: str = "cli", scopes: str = "read,write"):
    """Create a scoped API token (printed once). MCP/extension tokens can never have the approve scope."""
    from . import auth as AU
    s = _s(); u = s.scalar(select(M.User).where(M.User.email == email.lower())); tok = AU.create_token(s, u, name, kind, scopes.split(",")); s.commit(); out({"token": tok})

@user_app.command("verify-audit")
def verify_audit():
    s = _s(); ok, bad = P.verify_audit_chain(s); out({"chain_ok": ok, "first_bad_entry": bad})

@app.command("export")
def export_data():
    from . import datarights as DR
    s = _s(); out(DR.export_all(s))

@app.command()
def scheduler(once: bool = typer.Option(False, help="run due slots once and exit")):
    """Run the durable scheduler (state in DB). Configure via the `schedule` setting."""
    from . import scheduler as SC
    if once: s = _s(); out(SC.run_cycle(s))
    else: SC.start_background()

@app.command()
def serve(port: int = 8000):
    import uvicorn; uvicorn.run("elsewhere.api:app", host="127.0.0.1", port=port)   # loopback only; put a TLS reverse proxy in front for remote access

@app.command()
def mcp():
    from .mcp_server import main; main()

if __name__ == "__main__": app()
