"""Interview prep pack: deterministic and evidence-grounded (no LLM, nothing invented).
Idea source: ai-job-search (MIT) '/interview' prep packs; implemented independently.
Every claim about the candidate quotes an evidence item from their confirmed CV; every employer claim quotes the posting."""
from __future__ import annotations
import re
from sqlalchemy import select
from . import models as M, visa as V
from .insights import VOCAB, _has

def _quote(text: str, term: str, width: int = 140) -> str:
    m = re.search(r"(?<![\w+#.])" + re.escape(term) + r"(?![\w+#])", text, re.I)
    if not m: return text[:width]
    a = max(0, m.start() - width // 2); return ("…" if a else "") + text[a:a + width].replace("\n", " ").strip() + "…"

def prep_pack(s, candidate: M.Candidate, job: M.Job) -> dict:
    if not candidate.cv_imported: raise ValueError("import and confirm your CV first; prep packs quote only your confirmed evidence")
    prof = s.scalar(select(M.CandidateProfile).where(M.CandidateProfile.candidate_id == candidate.id))
    if not prof or not prof.confirmed: raise ValueError("confirm the parsed CV profile first")
    desc = job.description or ""
    terms = [t for t in VOCAB if _has(desc, t)]
    ev = [e for e in (candidate.evidence or []) if e.get("text")]
    topics, gaps = [], []
    for t in terms:
        hits = [e for e in ev if _has(e["text"], t)]
        row = {"topic": t, "posting_quote": _quote(desc, t)}
        if hits: topics.append({**row, "your_evidence": [{"id": e.get("id"), "kind": e.get("kind"), "text": e["text"][:240]} for e in hits[:3]]})
        else: gaps.append({**row, "advice": "Not in your CV evidence. Be honest if asked: say what you have done that is closest, or that you are learning it. Do not claim experience you lack."})
    stories = [{"id": e.get("id"), "text": e["text"][:240]} for e in ev if e.get("kind") in ("achievement", "experience", "project")][:6]
    v = job.visa; asks = ["What does the first 90 days look like, and how is success measured?", "Who would I work with day to day, and how big is the team?"]
    if v is not None and v.visa_class in (V.SPONSORSHIP_CONFIRMED, V.WORK_PERMIT_CONFIRMED):
        asks.append("The posting mentions visa or work-permit support. Which route is used for this role, who pays, and what is the usual timeline?")
        facts = [f"Posting evidence: \"{x.get('quote','')[:200]}\"" for x in (v.evidence or [])[:2]]
    elif v is not None and v.visa_class in (V.SPONSORSHIP_UNAVAILABLE, V.LOCAL_AUTH_REQUIRED, V.CONFLICT):
        asks.append("Please confirm whether visa sponsorship is available for this role before we go further.")
        facts = ["The posting indicates sponsorship is unavailable or conflicting. Resolve this first; do not assume."]
    else:
        asks.append("Does the company sponsor work visas or relocation for this role? The posting does not say.")
        facts = ["Sponsorship is not stated in the posting; ask early."]
    return {"job": {"id": job.id, "title": job.title, "company": job.company.name, "location": job.location},
            "strong_topics": topics, "gap_topics": gaps, "story_candidates": stories,
            "visa_and_relocation": {"class": v.visa_class if v else None, "notes": facts},
            "questions_to_ask": asks,
            "note": "Topics come from a fixed vocabulary matched in the posting. Stories are your own CV items, quoted. This is a preparation aid, not predicted interview questions."}
