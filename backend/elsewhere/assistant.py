"""Assistant: maps natural language to REAL backend tools (database queries / policy-gated actions). It cannot invent vacancies or statuses: every
row in a reply comes from the database, and an empty result is reported as empty. No LLM is required (an LLM may later improve intent parsing only)."""
from __future__ import annotations
import datetime as dt, re
from sqlalchemy import select, func, or_
from . import models as M, services as S, policy as P

REGIONS = {
 "europe": ["Germany","France","Ireland","United Kingdom","Netherlands","Spain","Sweden","Switzerland","Italy","Poland","Denmark","Norway","Finland","Austria","Belgium","Portugal","Czech","Estonia","Lithuania","Latvia"],
 "middle east": ["United Arab Emirates","Saudi Arabia","Qatar","Bahrain","Kuwait","Oman"], "gulf": ["United Arab Emirates","Saudi Arabia","Qatar","Bahrain","Kuwait","Oman"],
 "uk": ["United Kingdom"], "asia": ["Singapore","Japan","Hong Kong","South Korea","Malaysia","Thailand","Vietnam","Indonesia","Philippines","Taiwan"],
 "north america": ["United States","Canada"], "usa": ["United States"], "us": ["United States"], "canada": ["Canada"], "australia": ["Australia"],
 "dubai": ["United Arab Emirates"], "uae": ["United Arab Emirates"], "singapore": ["Singapore"], "germany": ["Germany"], "ireland": ["Ireland"], "netherlands": ["Netherlands"], "france": ["France"],
}
CITY_HINT = {"dubai": "dubai", "abu dhabi": "abu dhabi"}
INDUSTRY = {"aerospace": r"aerospace|aviation|satellite|space\b", "marine": r"marine|maritime|shipping|offshore", "luxury": r"luxury|fashion|jewel", "gaming": r"\bgame|gaming|simulation",
            "biotech": r"biotech|pharma|genomic|clinical", "energy": r"energy|oil|gas|renewable|solar|wind|commodit", "mining": r"mining|mineral", "equine": r"equine|horse|racing", "hospitality": r"hospitality|hotel|tourism|travel",
            "finance": r"finance|bank|invest|trading|fintech", "logistics": r"logistics|supply chain|freight"}

def _fmt(j: M.Job, m: M.Match | None):
    v = j.visa; evs = (v.evidence if v else []) or []
    ev = next((e["quote"] for e in evs if e["kind"].startswith(("sponsorship", "work_permit", "authorisation", "international")) ), evs[0]["quote"] if evs else None)
    return {"job_id": j.id, "company": j.company.name, "title": j.title, "country": j.country, "posted": j.posted_at.date().isoformat() if j.posted_at else None,
            "visa": v.visa_class if v else None, "relocation": v.relocation_class if v else None, "tier": (m.detail.get("tier") if m else None), "score": (m.score if m else None),
            "evidence": ev, "url": j.job_url}

def search(s, cand, text: str, limit=10) -> dict:
    t = text.lower(); stmt = select(M.Job, M.Match).join(M.Match, (M.Match.job_id == M.Job.id) & (M.Match.candidate_id == cand.id)).join(M.VisaAssessment, M.VisaAssessment.job_id == M.Job.id).where(M.Job.status == "discovered")
    filters = []; countries = set(); cities = []
    for k, cs in REGIONS.items():
        if re.search(r"(?<![a-z])" + re.escape(k) + r"(?![a-z])", t): countries |= set(cs)
    for k, c in CITY_HINT.items():
        if k in t: cities.append(c)
    if countries or cities:
        conds = [M.Job.country.in_(countries)] if countries else []
        conds += [M.Job.location.ilike(f"%{c}%") for c in cities]; stmt = stmt.where(or_(*conds)); filters.append("region: " + ", ".join(sorted(countries)) + (f" / city {cities}" if cities else ""))
    if re.search(r"sponsor|visa", t): stmt = stmt.where(M.VisaAssessment.visa_class.in_(["visa_sponsorship_confirmed", "work_permit_assistance_confirmed"])); filters.append("visa sponsorship/work permit explicitly confirmed")
    if re.search(r"relocat", t): stmt = stmt.where(M.VisaAssessment.relocation_class == "relocation_confirmed"); filters.append("relocation explicitly confirmed")
    if re.search(r"accommodation|flights?|housing|travel (?:paid|covered)", t): stmt = stmt.where(or_(M.Job.description.ilike("%accommodation%"), M.Job.description.ilike("%flights%"), M.Job.description.ilike("%housing%"))); filters.append("mentions accommodation/flights/housing")
    if re.search(r"\bremote\b", t): stmt = stmt.where(M.Job.remote == True); filters.append("remote")  # noqa
    if re.search(r"graduate|entry|junior|early career|new grad", t): stmt = stmt.where(or_(M.Job.title.ilike("%graduate%"), M.Job.title.ilike("%junior%"), M.Job.title.ilike("%associate%"), M.Job.title.ilike("%entry%"), M.Job.experience_level.in_(["entry_level", "associate"]))); filters.append("early-career")
    if re.search(r"recent|new|last (?:7|seven) days|this week|posted", t): stmt = stmt.where(M.Job.posted_at >= M.now() - dt.timedelta(days=7)); filters.append("posted in the last 7 days")
    for name in INDUSTRY:
        if name in t:
            stmt = stmt.where(or_(M.Job.description.ilike(f"%{name}%"), M.Job.title.ilike(f"%{name}%"))); filters.append(f"industry keyword: {name}")
    rows = s.execute(stmt.order_by(M.Match.score.desc().nullslast()).limit(500)).all()
    res = rows
    return {"filters": filters or ["none (all stored vacancies)"], "count": len(res), "results": [_fmt(j, m) for j, m in res[:limit]]}

def handle(s, cand, text: str) -> dict:
    t = text.lower().strip(); called = []
    if re.search(r"\b(pause|stop)\b.*\b(auto|automation|everything|all|apply)|emergency stop", t):
        S.pause_all(s, True, "assistant"); called.append("pause_all"); return {"reply": "Emergency stop is ON. Every submission path is blocked until you turn it off.", "tools": called}
    if re.search(r"\b(resume|unpause|turn on)\b.*\b(automation|auto)", t) and "auto apply" not in t:
        return {"reply": "I will not re-enable automation from chat. Turn the emergency stop off yourself in the app or CLI (`elsewhere pause --no-on`).", "tools": called}
    if re.search(r"submitted|applied|sent", t) and re.search(r"week|today|recent|7 days|all|every", t):
        days = 1 if "today" in t else 7; called.append("list_applications")
        rows = [a for a in s.scalars(select(M.Application).where(M.Application.state.in_(["submitted", "interviewing", "offer", "rejected"]), M.Application.updated_at >= M.now() - dt.timedelta(days=days)))]
        return {"reply": f"{len(rows)} application(s) with a confirmed submission in the last {days} day(s)." if rows else f"No confirmed submissions in the last {days} day(s). Nothing has been submitted that I can verify.",
                "results": [{"application_id": a.id, "company": a.job.company.name, "title": a.job.title, "state": a.state} for a in rows], "tools": called}
    if "prepare" in t and re.search(r"application", t):
        n = next((int(x) for x in re.findall(r"\b(\d+)\b", t)), None) or {"one": 1, "two": 2, "three": 3, "five": 5, "ten": 10}.get(next((w for w in re.findall(r"[a-z]+", t) if w in ("one","two","three","five","ten")), ""), 5)
        called += ["search_jobs", "prepare_application"]
        rows = s.execute(select(M.Job, M.Match).join(M.Match, M.Match.job_id == M.Job.id).where(M.Match.candidate_id == cand.id, M.Match.eligible == True).order_by(M.Match.score.desc()).limit(n)).all()  # noqa
        if not rows: return {"reply": "No vacancy currently passes every eligibility gate, so I prepared nothing. Ask me for 'verify visa' candidates or widen the preferences.", "results": [], "tools": called}
        out = []
        for j, mt in rows:
            a = S.create_application(s, cand, j); a.state = "awaiting_review"; out.append({"application_id": a.id, **_fmt(j, mt)})
        return {"reply": f"Shortlisted {len(out)} eligible job(s) as awaiting review. Nothing is submitted: each needs your explicit approval.", "results": out, "tools": called}
    if re.search(r"how many|overview|status|summary|stats", t):
        called.append("get_overview")
        return {"reply": f"{s.scalar(select(func.count()).select_from(M.Company).where(M.Company.verified))} verified employer boards, {s.scalar(select(func.count()).select_from(M.Job).where(M.Job.status == 'discovered'))} open vacancies stored, "
                         f"{s.scalar(select(func.count()).select_from(M.Match).where(M.Match.eligible))} pass every gate, {s.scalar(select(func.count()).select_from(M.Application))} applications.", "tools": called}
    if re.search(r"find|search|show|list|look for|jobs|roles|vacanc", t):
        called.append("search_jobs"); r = search(s, cand, t)
        total = s.scalar(select(func.count()).select_from(M.Job).where(M.Job.status == "discovered"))
        if r["count"] == 0: return {"reply": f"No stored vacancy matches ({'; '.join(r['filters'])}). The database holds {total} open vacancies; I only report what is stored and verified. Adding more employer boards or widening filters may help.", "results": [], "tools": called, **r}
        return {"reply": f"{r['count']} stored vacancy(ies) match ({'; '.join(r['filters'])}). Showing {len(r['results'])}. Visa/relocation claims are quoted employer wording; verify before applying.", "tools": called, **r}
    return {"reply": "I can: search stored vacancies (region, visa sponsorship, relocation, remote, accommodation/flights, industry), shortlist your strongest eligible jobs for review, list submitted applications, show an overview, or pause all automation.", "tools": called}
