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

@mcp.tool()
def get_profile() -> dict:
    """Candidate profile status and parsed CV (contact details included; treat as private)."""
    from .api import get_profile as gp
    return gp()

@mcp.tool()
def tailor_documents(job_id: int, mode: str = "conservative") -> dict:
    """Generate an evidence-bound résumé + cover letter draft. Never fabricates; stored as drafts, never submitted."""
    from .api import tailor, Tailor
    return tailor(job_id, Tailor(mode=mode))

@mcp.tool()
def answer_screening_question(job_id: int, question: str) -> dict:
    """Answer from CV/answer bank; legal and sensitive questions return status needs_user instead of a guess."""
    from .api import answer, Q
    return answer(job_id, Q(question=question))

@mcp.tool()
def ask_assistant(message: str) -> dict:
    """Natural-language front end over the same real tools; never invents data."""
    from .api import assistant_chat, Chat
    return assistant_chat(Chat(message=message))

def main(): mcp.run()
if __name__ == "__main__": main()
