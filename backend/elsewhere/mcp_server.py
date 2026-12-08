"""MCP server (stdio). Thin wrapper over the same services; submissions pass policy.authorize_submission."""
from __future__ import annotations
from mcp.server.mcpserver import MCPServer
from . import services as S, policy as P, models as M
from .api import jobs as api_jobs, overview, applications as api_apps, companies as api_companies

mcp = MCPServer("elsewhere-ai")

@mcp.tool()
def search_jobs(eligible_only: bool = True, query: str | None = None, limit: int = 20) -> list:
    """Search stored vacancies (real scanned data only). Includes visa evidence and match gates."""
    return api_jobs(eligible=True if eligible_only else None, limit=limit, q=query)

@mcp.tool()
def get_overview() -> dict:
    """Counts from the real database; nothing is fabricated."""
    return overview()

@mcp.tool()
def list_companies() -> list: return api_companies()

@mcp.tool()
def prepare_application(job_id: int) -> dict:
    """Shortlist a job. Does not submit anything."""
    from .db import session
    with session() as s:
        j = s.get(M.Job, job_id)
        if not j: return {"error": "job not found"}
        a = S.create_application(s, S.seed_candidate(s), j); s.commit(); return {"application_id": a.id, "state": a.state}

@mcp.tool()
def check_submission_authorisation(application_id: int) -> dict:
    """Run the backend authorisation policy. This tool never submits; approval must be given by the user in the app/CLI."""
    from .db import session
    with session() as s: d = P.authorize_submission(s, application_id, "mcp"); s.commit(); return {"allowed": d.allowed, "reasons": d.reasons}

@mcp.tool()
def list_applications() -> list: return api_apps()

@mcp.tool()
def pause_all_automation() -> dict:
    """Emergency stop: blocks every submission path."""
    from .db import session
    with session() as s: S.pause_all(s, True, "mcp"); s.commit(); return {"emergency_stop": True}

def main(): mcp.run()
if __name__ == "__main__": main()
