"""Hard eligibility gates first, then a transparent score. No hiring-probability numbers are produced."""
from __future__ import annotations
import datetime as dt, math, re
from collections import Counter
from . import visa as V

DEFAULT_PREFS = {
    "exclude_countries": ["India"], "max_job_age_days": 7, "include_older": False,
    "work_authorised_countries": [],           # countries where the candidate already has the right to work
    "require_visa_evidence": True, "require_entry_signal": True, "min_score": 40,
    "target_terms": ["data analyst", "business analyst", "analytics", "artificial intelligence", "finance", "graduate", "associate", "junior", "entry level"],
    "exclude_title_terms": ["intern", "internship", "volunteer", "unpaid", "scholarship", "apprentice", "phd", "fellowship"],
    "senior_terms": ["senior", "staff", "principal", "director", "head of", "vp ", "vice president", "lead", "manager", "chief", "architect"],
    "entry_terms": ["graduate", "junior", "entry", "associate", "early career", "new grad", "trainee", "analyst i"],
}
OK_VISA = {V.SPONSORSHIP_CONFIRMED, V.WORK_PERMIT_CONFIRMED, V.INTL_REMOTE}

def _tok(t): return re.findall(r"[a-z][a-z+#.]{1,}", t.lower())
def cosine(a: str, b: str) -> float:
    ca, cb = Counter(_tok(a)), Counter(_tok(b))
    dot = sum(ca[k] * cb[k] for k in ca if k in cb)
    na = math.sqrt(sum(v * v for v in ca.values())); nb = math.sqrt(sum(v * v for v in cb.values()))
    return dot / (na * nb) if na and nb else 0.0

def evaluate(job: dict, visa: dict, cand: dict, prefs: dict | None = None, now: dt.datetime | None = None) -> dict:
    p = {**DEFAULT_PREFS, **(cand.get("preferences") or {}), **(prefs or {})}
    now = now or dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)
    title = job["title"].lower(); desc = job.get("description") or ""
    fails, warns = [], []
    country = job.get("country")
    vclass, rclass = visa["visa_class"], visa["relocation_class"]
    # --- hard gates ---
    if country and country in p["exclude_countries"] and not (job.get("remote") and vclass == V.INTL_REMOTE):
        fails.append(f"Located in excluded country: {country}")
    if any(re.search(r"\b" + re.escape(t) + r"(?:s|ship|ships)?\b", title) for t in p["exclude_title_terms"]): fails.append("Unpaid/internship/academic-type role excluded by default")
    posted = job.get("posted_at")
    if posted is None:
        if not p["include_older"]: fails.append("Posting date unknown; cannot confirm it is within the freshness window")
    else:
        age = (now - posted).days
        if age > p["max_job_age_days"] and not p["include_older"]: fails.append(f"Posted {age} days ago (limit {p['max_job_age_days']})")
    if vclass in (V.SPONSORSHIP_UNAVAILABLE, V.LOCAL_AUTH_REQUIRED, V.CONFLICT):
        authorised = country in p["work_authorised_countries"]
        if not authorised: fails.append(f"Immigration gate: {vclass}")
    elif vclass == V.INTL_REMOTE:
        if not job.get("remote"): fails.append("International-remote wording found but the role is not marked remote")
    elif vclass in OK_VISA: pass
    elif rclass == V.RELOC_CONFIRMED and country in p["work_authorised_countries"]: pass
    elif p["require_visa_evidence"]:
        fails.append("No confirmed visa/work-permit support or established work eligibility" +
                     (" (relocation alone does not imply visa sponsorship)" if rclass == V.RELOC_CONFIRMED else ""))
    if job.get("experience_level") in ("mid_senior_level", "director", "executive"): fails.append(f"Employer-declared experience level: {job['experience_level']}")
    if job.get("experience_level") in ("mid_senior_level", "director", "executive"): fails.append(f"Employer-declared experience level: {job['experience_level']}")
    senior = any(s in title for s in p["senior_terms"]); entry = job.get("experience_level") in ("entry_level", "associate") or any(s in title for s in p["entry_terms"]) or bool(re.search(r"new grad|recent graduate|early[- ]career|entry[- ]level|graduate (?:program|scheme|role)", desc.lower()))
    if senior and not entry: fails.append("Seniority mismatch for an early-career candidate")
    m = re.findall(r"(\d+)\s*\+?\s*(?:-\s*\d+\s*)?years", desc.lower())
    req_years = max((int(x) for x in m), default=0)
    if p["require_entry_signal"] and not senior and not entry and not (0 < req_years <= 2) and not re.search(r"no (?:prior |previous )?experience (?:is )?(?:required|necessary)|recent graduates?|0\s*-\s*2 years", desc.lower()):
        fails.append("No early-career signal (title/description/years); not assumed to be entry-level")
    if req_years >= 5: fails.append(f"Requires ~{req_years}+ years of experience")
    elif req_years >= 3: warns.append(f"Mentions {req_years}+ years of experience")
    immig_soft = [f for f in fails if f.startswith("No confirmed visa/work-permit")]
    hard = [f for f in fails if f not in immig_soft]
    if hard: return {"eligible": False, "tier": "ineligible", "score": None, "gate_failures": fails, "warnings": warns}

    # --- scoring (only for jobs that passed) ---
    evidence_text = " ".join(e["text"] for e in cand.get("evidence", [])) + " " + " ".join(p["target_terms"])
    sem = cosine(evidence_text, f"{job['title']} {desc[:4000]}")
    matched = [t for t in p["target_terms"] if t in (title + " " + desc.lower())]
    kw = len(matched) / max(1, len(p["target_terms"]))
    fresh = 1.0 if posted and (now - posted).days <= 2 else 0.7 if posted and (now - posted).days <= 7 else 0.3
    level = 1.0 if entry else 0.6 if not senior else 0.3
    vis = 1.0 if vclass in (V.SPONSORSHIP_CONFIRMED, V.WORK_PERMIT_CONFIRMED) else 0.8
    score = round(100 * (0.35 * min(1, sem * 4) + 0.25 * min(1, kw * 3) + 0.15 * level + 0.1 * fresh + 0.15 * vis), 1)
    reasons_apply = [f"Immigration evidence: {vclass}"] + ([f"Matches: {', '.join(matched)}"] if matched else []) + (["Early-career title/description"] if entry else [])
    reasons_avoid = warns + ([] if matched else ["No target terms found in title/description"]) + ([] if cand.get("cv_imported") else ["Candidate evidence is user-stated only; CV not imported"])
    if immig_soft:   # passes every gate except missing visa evidence: surfaced for human verification, never auto-eligible
        tier = "relocation_only" if rclass == V.RELOC_CONFIRMED else "verify_visa" if vclass == V.GENERAL_UNCONFIRMED else "unconfirmed"
        reasons_avoid = ["Visa sponsorship NOT confirmed for this role: verify with the employer before applying"] + reasons_avoid
        return {"eligible": False, "tier": tier, "score": score, "gate_failures": immig_soft, "matching_qualifications": matched, "missing_mandatory": [],
                "missing_preferred": [x for x in p["target_terms"] if x not in matched][:5], "components": {"semantic": round(sem, 3), "keyword": round(kw, 3), "level": level, "freshness": fresh},
                "reasons_to_apply": reasons_apply[1:], "reasons_to_avoid": reasons_avoid, "warnings": warns, "application_difficulty": "high" if req_years >= 3 else "medium" if not entry else "low"}
    return {"eligible": score >= p["min_score"], "tier": "eligible" if score >= p["min_score"] else "ineligible", "score": score, "gate_failures": [] if score >= p["min_score"] else [f"Score {score} below threshold {p['min_score']}"],
            "matching_qualifications": matched, "missing_mandatory": [], "missing_preferred": [p for p in p["target_terms"] if p not in matched][:5],
            "components": {"semantic": round(sem, 3), "keyword": round(kw, 3), "level": level, "freshness": fresh, "visa": vis},
            "reasons_to_apply": reasons_apply, "reasons_to_avoid": reasons_avoid, "warnings": warns,
            "application_difficulty": "high" if req_years >= 3 else "medium" if not entry else "low",
            "note": "missing_mandatory requires structured requirement extraction (not yet implemented); no hiring probability is estimated"}
