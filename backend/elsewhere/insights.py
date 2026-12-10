"""Deterministic pipeline analytics and skill-gap analysis (no LLM calls, plain DB queries).
Idea source: career-ops (MIT) "rejection-pattern analysis" and ai-job-search (MIT) "/upskill gap analysis"; implemented independently."""
from __future__ import annotations
import re, statistics, datetime as dt
from collections import Counter
from sqlalchemy import select
from . import models as M

# Curated vocabulary: gaps are only reported for these terms, so the output is checkable, never invented.
VOCAB = ["python","sql","java","javascript","typescript","go","rust","c++","c#","scala","kotlin","swift","ruby","php","r",
 "react","vue","angular","node.js","django","flask","fastapi","spring","aws","azure","gcp","kubernetes","docker","terraform","ansible","jenkins",
 "postgresql","mysql","mongodb","redis","kafka","spark","airflow","dbt","snowflake","bigquery","tableau","power bi","excel","looker",
 "machine learning","deep learning","nlp","llm","pytorch","tensorflow","scikit-learn","pandas","numpy","statistics","a/b testing",
 "ci/cd","git","linux","rest","graphql","microservices","agile","scrum","jira","figma","salesforce","sap","etl","data modeling","product management","stakeholder management"]

def _has(text: str, term: str) -> bool:
    return re.search(r"(?<![\w+#.])" + re.escape(term) + r"(?![\w+#])", text, re.I) is not None

def funnel(s, candidate_id: int, now: dt.datetime | None = None) -> dict:
    apps = list(s.scalars(select(M.Application).where(M.Application.candidate_id == candidate_id)))
    by_state = Counter(a.state for a in apps)
    sent = [a for a in apps if a.state in {"submitted", "interviewing", "rejected", "offer", "no_response"}]
    answered = [a for a in sent if a.state in {"interviewing", "rejected", "offer"}]
    days = [(a.updated_at - a.created_at).days for a in answered if a.updated_at and a.created_at]
    by_ats: dict[str, Counter] = {}
    for a in sent: by_ats.setdefault(a.job.company.ats, Counter())[a.state] += 1
    stale = [{"application_id": a.id, "title": a.job.title, "company": a.job.company.name} for a in apps
             if a.state in {"shortlisted", "preparing", "awaiting_review"} and a.job.status == "expired"]
    return {"by_state": dict(by_state), "submitted_total": len(sent), "responses": len(answered),
            "response_rate": round(len(answered) / len(sent), 3) if sent else None,
            "median_days_to_response": statistics.median(days) if days else None,
            "by_ats": {k: dict(v) for k, v in by_ats.items()},
            "stale_open_applications": stale,
            "note": "Rates need submitted applications; with fewer than ~10 they are not statistically meaningful."}

def skill_gaps(s, candidate_id: int, min_jobs: int = 3, limit: int = 15) -> dict:
    prof = s.scalar(select(M.CandidateProfile).where(M.CandidateProfile.candidate_id == candidate_id))
    have_text = " ".join(str(x) for x in ((prof.data or {}).get("skills") or [])) if prof else ""
    have_text += " " + (prof.raw_text if prof and prof.confirmed else "")
    jobs = list(s.scalars(select(M.Job).join(M.Match, M.Match.job_id == M.Job.id).where(M.Match.candidate_id == candidate_id, M.Match.eligible, M.Job.status != "expired")))
    if not jobs: return {"eligible_jobs": 0, "gaps": [], "covered": [], "profile_confirmed": bool(prof and prof.confirmed), "note": "No eligible jobs yet."}
    cnt = Counter(t for j in jobs for t in VOCAB if _has(j.description or "", t))
    rows = [{"skill": t, "jobs": n, "share": round(n / len(jobs), 3), "in_profile": _has(have_text, t)} for t, n in cnt.most_common() if n >= min_jobs]
    return {"eligible_jobs": len(jobs), "profile_confirmed": bool(prof and prof.confirmed),
            "gaps": [r for r in rows if not r["in_profile"]][:limit], "covered": [r for r in rows if r["in_profile"]][:limit],
            "note": "Counts keyword mentions from a fixed vocabulary in eligible jobs; absence from your CV may mean it is not listed, not that you lack it. Never add a skill you do not have."}
