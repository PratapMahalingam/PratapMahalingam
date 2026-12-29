"""Paths and defaults. Private data lives OUTSIDE the repository (EVA_HOME, default ~/.eva) so it can never be committed."""
from __future__ import annotations
import os, pathlib

def home() -> pathlib.Path:
    p = pathlib.Path(os.environ.get("EVA_HOME", "~/.eva")).expanduser()
    (p / "private").mkdir(parents=True, exist_ok=True)
    try: p.chmod(0o700)
    except OSError: pass
    return p

def private(name: str) -> pathlib.Path: return home() / "private" / name
def outdir(name: str) -> pathlib.Path:
    d = home() / name; d.mkdir(parents=True, exist_ok=True); return d

def use_eva_database() -> None:
    """Point the Elsewhere engine at EVA's private SQLite file unless DATABASE_URL is already set."""
    os.environ.setdefault("DATABASE_URL", f"sqlite:///{home() / 'eva.db'}")

# Owner-level policy defaults. Hard eligibility rules are NEVER changed by the learning loop.
DEFAULT_POLICY = {
    "exclude_countries": [],   # owner-specific values come from kb.json owner_settings
    "priority_countries": ["United Arab Emirates", "Singapore", "Switzerland", "Germany", "Netherlands", "Ireland", "Luxembourg", "Finland",
                           "Sweden", "Denmark", "Norway", "Austria", "Malaysia", "Australia"],
    "daily_submission_cap": 5, "per_company_30d": 1,
    }
