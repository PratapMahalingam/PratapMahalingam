from __future__ import annotations
from . import models as M, profile as PR, tailor as T, answers as A
from .ai import get_provider

def tailor_for_job(s, cand: M.Candidate, job: M.Job, mode: str = "conservative", provider=None, with_cover_letter: bool = True) -> dict:
    prof = PR.require_confirmed(s, cand); row = PR.get_profile_row(s, cand)
    provider = provider if provider is not None else (get_provider() if mode == "evidence_based" else None)
    jd = {"title": job.title, "description": job.description}
    r = T.build_resume(prof, jd, mode, provider, raw_text=row.raw_text)
    diff = T.diff_against(row.raw_text, r["markdown"], r["changes"])
    docs = [M.GeneratedDocument(candidate_id=cand.id, job_id=job.id, kind="resume", mode=mode, content=r["markdown"], evidence_ids=r["evidence_ids"], diff=diff, llm_used=r["llm_used"])]
    out = {"resume": r, "diff": diff}
    if with_cover_letter:
        cl = T.build_cover_letter(prof, jd, job.company.name, prof.get("answer_bank"))
        docs.append(M.GeneratedDocument(candidate_id=cand.id, job_id=job.id, kind="cover_letter", mode="deterministic", content=cl["markdown"], evidence_ids=cl["evidence_ids"]))
        out["cover_letter"] = cl
    for d in docs: s.add(d)
    s.flush(); out["document_ids"] = [d.id for d in docs]; return out

def answer_for_job(s, cand, job: M.Job, question: str, provider=None) -> dict:
    prof = PR.require_confirmed(s, cand)
    return A.answer_question(question, prof, country=job.country, provider=provider)
