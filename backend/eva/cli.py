"""`eva` command line. All state lives in EVA_HOME (default ~/.eva), never in the repository."""
from __future__ import annotations
import json, sys
import typer
from . import config as C

app = typer.Typer(help="EVA - Executive Virtual Assistant")

def _s():
    C.use_eva_database()
    from elsewhere import db
    from . import models  # noqa
    db.init_db(); return db.session()

def out(x): typer.echo(json.dumps(x, indent=2, default=str))

@app.command()
def cycle(scan: bool = True, prepare: int = 5, dry_run: bool = typer.Option(False, help="fill official forms and screenshot (needs form hosts allowed)")):
    """Run one full daily cycle. Never submits."""
    from . import cycle as CY
    out(CY.run(do_scan=scan, prepare_limit=prepare, dry_run=dry_run))

@app.command()
def submit(application_id: int):
    """Submit ONE application for real. Needs an active mandate covering it (or a per-item approval). Never retried once started."""
    from . import cycle as CY
    out(CY.submit_one(application_id))

@app.command()
def digest():
    from . import cycle as CY
    typer.echo(CY.digest(_s()))

@app.command()
def chat(text: str):
    from . import persona, kb
    s = _s(); r = persona.handle(s, kb.candidate(s), text); s.commit(); out(r)

@app.command()
def prepare(job_id: int):
    from elsewhere import models as M
    from . import apply as AP, kb
    s = _s(); r = AP.prepare(s, kb.candidate(s), s.get(M.Job, job_id)); s.commit(); out(r)

@app.command("dry-run")
def dry_run(application_id: int, headed: bool = False):
    """Fill the official form and screenshot it. Never clicks submit."""
    from . import apply as AP
    s = _s(); out(AP.execute(s, application_id, dry_run=True, headless=not headed))

@app.command()
def stop():
    """Emergency stop: blocks every submission path and revokes the mandate."""
    from elsewhere import services as S, mandates as MD
    s = _s(); S.pause_all(s, True, "eva-cli"); MD.revoke_all(s, "eva-cli"); s.commit(); typer.echo("Emergency stop ON. Mandate revoked.")

@app.command()
def resume():
    if not sys.stdin.isatty(): raise typer.Exit("resume needs an interactive terminal")
    from elsewhere import services as S
    s = _s(); S.pause_all(s, False, "eva-cli"); s.commit(); typer.echo("Emergency stop off. Autonomy still needs an active mandate.")

@app.command("mandate-grant")
def mandate_grant(email: str = typer.Option(..., prompt=True), days: int = 30, daily_cap: int = 5, weekly_cap: int = 20, min_score: int = 55,
                  countries: str = typer.Option("", help="comma list; empty = any country not excluded in kb.json")):
    """Grant EVA a scoped, expiring standing authorisation to submit job applications. Needs the owner password on a TTY."""
    if not sys.stdin.isatty(): raise typer.Exit("a mandate can only be granted from an interactive terminal")
    from sqlalchemy import select
    from elsewhere import models as M, mandates as MD
    s = _s(); u = s.scalar(select(M.User).where(M.User.email == email.lower()))
    if not u: raise typer.Exit("no such user; create one with `elsewhere user-create` (DATABASE_URL pointing at EVA_HOME/eva.db)")
    pw = typer.prompt("Owner password", hide_input=True)
    md = MD.grant(s, user_id=u.id, password=pw, days=days, scope={"daily_cap": daily_cap, "weekly_cap": weekly_cap, "min_score": min_score, "exclude_countries": __import__("eva.kb", fromlist=["settings"]).settings()["exclude_countries"],
                                                                   "countries": [c.strip() for c in countries.split(",") if c.strip()]})
    s.commit(); out({"mandate_id": md.id, "expires_at": md.expires_at, "scope": md.scope})

@app.command("mandate-revoke")
def mandate_revoke():
    from elsewhere import mandates as MD
    s = _s(); n = MD.revoke_all(s, "eva-cli"); s.commit(); typer.echo(f"revoked {n}")

@app.command()
def export():
    from . import cycle as CY
    out(CY.export_state(_s()))

@app.command()
def dump(out_dir: str):
    """Write the private state bundle (for the owner-only Command Centre database). Never write it inside the repository."""
    import pathlib
    from . import bundle
    out(bundle.dump(_s(), pathlib.Path(out_dir)))

@app.command()
def restore(src: str):
    """Rebuild EVA_HOME and the ledger in a fresh container. SRC is a bundle directory, or the vault export file from db_list(as_file)."""
    import pathlib, tempfile
    from . import bundle
    p = pathlib.Path(src)
    if p.is_file(): d = pathlib.Path(tempfile.mkdtemp(prefix="eva-vault-")); bundle.from_db_export(p, d); p = d
    out(bundle.restore(_s(), p))

if __name__ == "__main__": app()
