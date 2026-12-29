"""Explainable opportunity classification and scoring. Hard eligibility always overrides numbers; scores are NOT selection probabilities."""
from __future__ import annotations
import datetime as dt, re
from . import strategy as ST

CLASSES = {
    "eligible_ready": "Eligible and ready for application",
    "eligible_missing_docs": "Eligible but requires missing documentation",
    "verify": "Potentially eligible: verification required",
    "stretch": "Stretch opportunity",
    "ineligible": "Confirmed ineligible",
    "expired": "Expired",
}
HARD_JOB_FAILS = ("Located in excluded", "Immigration gate", "Unpaid/internship", "Requires ~", "Seniority mismatch", "Employer-declared experience level", "Posted ")
DOC_NEEDS = [("transcript", r"transcripts?"), ("references", r"reference letters?|letters? of recommendation|two referees|referees?"),
             ("writing_sample", r"writing sample"), ("research_proposal", r"research proposal|project proposal"), ("english_test", r"ielts|toefl|english (?:language )?(?:test|certificate|proficiency)"),
             ("degree_certificate", r"degree certificate|diploma copy|copy of (?:your )?degree")]
HAVE_DOCS = {"cv", "cover_letter"}        # what EVA can produce itself from verified facts
RELIABILITY = {"greenhouse": 92, "lever": 92, "ashby": 92, "smartrecruiters": 88, "workable": 88, "personio": 88, "employer_site": 85,
               "euraxess": 88, "university": 90, "findaphd": 72, "aggregator": 65, "indeed": 70}

def docs_required(text: str) -> list[str]:
    t = (text or "").lower(); return [k for k, rx in DOC_NEEDS if re.search(rx, t)]

ENG_TITLE = re.compile(r"\b(?:software|hardware|firmware|frontend|front-end|backend|back-end|full[- ]?stack|machine learning|ml|rendering|engine|security|platform|"
                       r"infrastructure|site reliability|devops|mechanical|electrical|civil|chemical|embedded|systems)\s+(?:software\s+)?(?:engineer|developer)\b|"
                       r"\b(?:engineer|developer|sre)\b(?!.*\b(?:sales|solutions? (?:consultant|architect)|business|commercial)\b)", re.I)

def needs_engineering_degree(title: str, kb_degrees: str = "") -> bool:
    """Engineering/developer titles normally require an engineering or CS degree. Only a degree in the owner's KB unlocks them."""
    if re.search(r"\b(?:sales|solutions?|business|commercial|customer|pre-?sales)\s+engineer", title or "", re.I): return False
    return bool(ENG_TITLE.search(title or "")) and not re.search(r"computer science|software engineering|b\.?tech|b\.?e\b|m\.?tech|engineering", kb_degrees or "", re.I)

def classify_job(job: dict, match: dict | None, source: str) -> dict:
    """job: title, description, status, country; match: Elsewhere Match.detail (+eligible, score)."""
    reasons, fails = [], []
    if job.get("status") == "expired": return _out("expired", ["Vacancy no longer listed on the employer's board"], {}, job, source)
    md = match or {}; tier = md.get("tier", "ineligible"); gf = md.get("gate_failures") or []
    hard = [f for f in gf if f.startswith(HARD_JOB_FAILS)]
    if hard: return _out("ineligible", hard, md, job, source)
    if tier in ("verify_visa", "relocation_only", "unconfirmed"):
        cls = "verify"; reasons = ["Visa sponsorship not confirmed for this role; verify with the employer before applying"] + gf
    elif tier == "eligible":
        missing = [d for d in docs_required(job.get("description", "")) if d not in HAVE_DOCS]
        cls = "eligible_missing_docs" if missing else "eligible_ready"
        reasons = [f"Passes every hard gate; immigration evidence: {md.get('reasons_to_apply', ['?'])[0]}"] + ([f"Needs: {', '.join(missing)}"] if missing else [])
        if any("years of experience" in w for w in md.get("warnings", [])): cls = "stretch"; reasons.append("Asks for more experience than you have: stretch")
        if needs_engineering_degree(job.get("title", ""), job.get("kb_degrees", "")):
            cls = "stretch"; reasons.append("Engineering/developer role: usually requires an engineering or computer-science degree, which your verified record does not show")
    elif any(f.startswith("Score ") for f in gf): cls = "stretch"; reasons = ["Eligible on hard gates but weak match on content"] + gf
    else: cls = "ineligible"; reasons = gf or ["Did not pass eligibility gates"]
    return _out(cls, reasons, md, job, source)

def classify_academic(o: dict, kb: dict, now: dt.datetime | None = None) -> dict:
    """o: title, description, deadline, funding, country, kind, source. Decisions quote the text they rest on."""
    now = now or dt.datetime.now(dt.timezone.utc).replace(tzinfo=None); t = (o.get("description") or "") + " " + o.get("title", ""); low = t.lower()
    reasons = []; ev = []
    def quote(rx):
        m = re.search(r"[^.]{0,120}" + rx + r"[^.]{0,120}", t, re.I); return m.group(0).strip() if m else None
    if o.get("deadline") and o["deadline"] < now: return _out("expired", [f"Deadline {o['deadline']:%d %b %Y} has passed"], {}, o, o.get("source", ""))
    nat = re.search(r"\b(?:eu|eea|uk|swiss|home)\s*(?:/\s*\w+\s*)?(?:nationals?|citizens?|students?|residents?) only|only (?:open to|for) (?:eu|eea|uk|home|swiss)|must (?:be|hold) (?:an? )?(?:eu|eea|uk|us) (?:citizen|national)|home fee status", low)
    if nat: return _out("ineligible", [f"Nationality/residency restriction: \"{quote(re.escape(nat.group(0)))}\""], {}, o, o.get("source", ""))
    if re.search(r"self[- ]funded|no funding (?:is )?available|applicants must (?:secure|provide) their own funding", low) and o.get("funding") not in ("fully_funded", "salaried"):
        return _out("ineligible", ["Not funded: " + (quote(r"self[- ]funded|no funding|own funding") or "self-funded")], {}, o, o.get("source", ""))
    cls = "eligible_ready"
    if o.get("kind") == "phd" and re.search(r"master'?s degree (?:in|within) (?:physics|chemistry|mathematics|electrical|mechanical|civil|chemical|computer science|engineering)", low) \
            and not re.search(r"or (?:a )?related|economics|business|management|finance|social science|interdisciplinary", low):
        cls = "stretch"; reasons.append("Asks for a technical master's in another discipline: " + (quote(r"master'?s degree (?:in|within)") or ""))
    eng = (kb.get("owner_settings") or {}).get("english") or {}
    req = re.search(r"ielts[^.\d]{0,40}(\d(?:\.\d)?)", low)
    if req and eng.get("score") is not None and float(req.group(1)) > float(eng["score"]):
        reasons.append(f"English requirement above your {eng.get('test', 'test')} {eng['score']} ({eng.get('year', '?')}): " + (quote(r"ielts") or "")); cls = "eligible_missing_docs" if cls == "eligible_ready" else cls
    missing = [d for d in docs_required(t) if d not in HAVE_DOCS]
    if missing and cls == "eligible_ready": cls = "eligible_missing_docs"
    if missing: reasons.append("Needs documents EVA cannot produce: " + ", ".join(missing))
    if o.get("funding") in (None, "unknown"): cls = "verify" if cls in ("eligible_ready", "eligible_missing_docs") else cls; reasons.append("Funding not confirmed on the source page")
    if not reasons: reasons.append("No disqualifying requirement found in the full description")
    return _out(cls, reasons, {}, o, o.get("source", ""), academic=True)

def _out(cls: str, reasons: list[str], md: dict, item: dict, source: str, academic: bool = False) -> dict:
    tags = ST.tag(f"{item.get('title','')} {item.get('description','')[:6000]}")
    elig = {"eligible_ready": 100, "eligible_missing_docs": 85, "verify": 55, "stretch": 40, "ineligible": 0, "expired": 0}[cls]
    suit = md.get("score") if md.get("score") is not None else (60 if academic and cls not in ("ineligible", "expired") else 0)
    fund = {"fully_funded": 100, "salaried": 100, "partial": 55, "unknown": 30, "self_funded": 0, None: 30}.get(item.get("funding"), 30) if academic else (70 if item.get("salary_text") else 50)
    strat = round(100 * ST.strategic_value(tags))
    rel = RELIABILITY.get(source, 60)
    ready = 100 if cls == "eligible_ready" else 60 if cls == "eligible_missing_docs" else 30 if cls in ("verify", "stretch") else 0
    career = round(0.5 * strat + 0.3 * fund + 0.2 * (100 if re.search(r"graduate|junior|associate|entry|doctoral|phd|fellow", item.get("title", "").lower()) else 50))
    scores = {"suitability": round(suit or 0), "mandatory_eligibility": elig, "career_value": career, "funding_attractiveness": fund,
              "source_reliability": rel, "application_readiness": ready, "strategic_importance": strat}
    pr = 0 if cls in ("ineligible", "expired") else round(0.25 * scores["suitability"] + 0.2 * elig + 0.15 * career + 0.15 * fund + 0.1 * rel + 0.15 * strat)
    return {"classification": cls, "label": CLASSES[cls], "reasons": reasons, "scores": scores, "priority": pr, "industries": tags,
            "disclaimer": "Scores explain fit and value; they are not chances of selection."}

FAMOUS = re.compile(r"oxford|cambridge|eth z|epfl|imperial college|mit\b|stanford|harvard|lse\b|london school of economics|max planck|ucl\b|tu munich|technical university of munich|karolinska", re.I)

def hidden_gem(o: dict, result: dict) -> tuple[bool, list[str]]:
    """A hidden gem is FUNDED + not ineligible + structurally accessible + strategically relevant. Every reason is a stated fact."""
    if result["classification"] in ("ineligible", "expired", "stretch"): return False, []
    why = []; t = (o.get("description", "") + " " + o.get("title", "")).lower()
    if o.get("funding") not in ("fully_funded", "salaried"): return False, []
    why.append("Fully funded or salaried (stated on the source page)")
    if (o.get("positions") or 0) >= 2: why.append(f"{o['positions']} positions advertised")
    if re.search(r"doctoral network|msca|marie sk|cohort|industrial (?:phd|doctorate)|industry partner|consortium", t): why.append("Cohort, doctoral network or industry-partnered programme")
    if re.search(r"economics|business|management|finance|social science|interdisciplinary|policy", t): why.append("Accepts or targets economics/business/interdisciplinary backgrounds")
    if result["scores"]["strategic_importance"] >= 50: why.append("Sits in one of your priority industries: " + ", ".join(ST.label(x) for x in result["industries"][:2]))
    if o.get("organisation") and not FAMOUS.search(o["organisation"]): why.append("Less-crowded institution (not a globally famous brand); competition level itself is not measured")
    return (len(why) >= 3), why
