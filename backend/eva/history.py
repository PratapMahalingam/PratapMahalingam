"""Import past applications (Tsenta export) for duplicate prevention and outcome learning. Deterministic analytics only."""
from __future__ import annotations
import datetime as dt, json, re
from collections import Counter
from sqlalchemy import select
from elsewhere import services as S
from . import models as E, config as C

STATUS = {"COMPLETED": "applied", "SKIPPED": "not_sent", "FAILED": "not_sent", "PENDING_SUBMIT_REVIEW": "not_sent", "PENDING_RESUME_REVIEW": "not_sent"}

def company_key(name: str) -> str:
    n = re.sub(r"\b(inc|ltd|llc|gmbh|ag|plc|group|limited|co|corp|corporation|bv|sa|se|pvt|private|company)\b\.?", " ", (name or "").lower())
    return re.sub(r"[^a-z0-9]+", " ", n).strip()

def _country(locs: list[str] | None) -> str | None:
    if not locs: return None
    loc = locs[0]; return loc.split(",")[-1].strip() or loc

def _dt(x):
    try: return dt.datetime.fromisoformat(x.replace("Z", "+00:00")).replace(tzinfo=None) if x else None
    except ValueError: return None

def import_tsenta(s, path=None, outcomes: dict | None = None) -> dict:
    """Upsert rows from the private Tsenta export. `outcomes` maps applicationId -> rejected|interviewing|offer when known."""
    rows = json.loads((path or C.private("tsenta_applications.json")).read_text()) if not isinstance(path, list) else path
    new = 0
    for r in rows:
        if not r.get("applicationId") or not r.get("companyName") or not r.get("jobTitle"): continue   # incomplete export rows carry no usable identity
        ex = s.scalar(select(E.ExternalApplication).where(E.ExternalApplication.source == "tsenta", E.ExternalApplication.source_id == r["applicationId"]))
        loc = ", ".join(r.get("locations") or []) or None
        fp = S.fingerprint(r["companyName"], r["jobTitle"], _country(r.get("locations")), loc)
        out = (outcomes or {}).get(r["applicationId"]) or STATUS.get(r["status"], "not_sent")
        if ex is None:
            ex = E.ExternalApplication(source="tsenta", source_id=r["applicationId"]); s.add(ex); new += 1
        ex.company = r["companyName"]; ex.title = r["jobTitle"]; ex.location = loc; ex.url = r.get("url"); ex.status = r["status"]
        ex.outcome = out if ex.outcome in (None, "applied", "not_sent") else ex.outcome
        ex.fingerprint = fp; ex.company_key = company_key(r["companyName"]); ex.applied_at = _dt(r.get("createdAt"))
    s.flush(); return {"rows": len(rows), "new": new}

def already_applied(s, company: str, title: str, country: str | None, location: str | None, url: str | None = None) -> E.ExternalApplication | None:
    """Duplicate check against history: same vacancy fingerprint, same URL, or same normalised company+title."""
    fp = S.fingerprint(company, title, country, location)
    q = select(E.ExternalApplication).where(E.ExternalApplication.outcome != "not_sent")
    for x in s.scalars(q.where(E.ExternalApplication.fingerprint == fp)): return x
    if url:
        for x in s.scalars(q.where(E.ExternalApplication.url == url)): return x
    ck, tn = company_key(company), re.sub(r"[^a-z0-9]+", " ", title.lower()).strip()
    for x in s.scalars(q.where(E.ExternalApplication.company_key == ck)):
        if re.sub(r"[^a-z0-9]+", " ", x.title.lower()).strip() == tn: return x
    return None

FAMILIES = [("engineering", r"engineer|developer|scientist|ml ops|devops|architect"), ("data", r"data|analytics|bi\b|business intelligence"),
            ("finance", r"financ|account|investment|equity|credit|treasury|fp&a"), ("business", r"business analyst|consult|strategy|operations|product"),
            ("research", r"research|evaluat|content analyst"), ("internship", r"intern|trainee|apprentice")]

def family(title: str) -> str:
    t = title.lower()
    return next((n for n, rx in FAMILIES if re.search(rx, t)), "other")

def analyse(s, totals: dict | None = None) -> dict:
    """Evidence-based diagnosis of past targeting. Reports counts, never causal claims."""
    rows = list(s.scalars(select(E.ExternalApplication)))
    sent = [r for r in rows if r.outcome != "not_sent"]
    fam = Counter(family(r.title) for r in sent)
    from .kb import settings
    excl = [c.lower() for c in settings().get("exclude_countries", [])]
    india = [r for r in sent if r.location and any(c in r.location.lower() for c in excl)]
    eng = [r for r in sent if family(r.title) == "engineering"]
    by_month = Counter(r.applied_at.strftime("%Y-%m") for r in sent if r.applied_at)
    findings = []
    if india: findings.append(f"{len(india)} of {len(sent)} sent applications were in countries your policy now excludes.")
    if eng: findings.append(f"{len(eng)} sent applications were engineering/scientist titles (e.g. '{eng[0].title}'), which usually require engineering or CS degrees you do not hold.")
    if by_month:
        peak = max(by_month.items(), key=lambda kv: kv[1]); findings.append(f"Volume peaked at {peak[1]} applications in {peak[0]}; high volume with a near-zero interview rate points to targeting, not effort.")
    if totals:
        rej, tr, iv = totals.get("rejected", 0), totals.get("tracked", 0), totals.get("interviewing", 0)
        if tr: findings.append(f"Of {tr} tracked applications, {rej} ({round(100 * rej / tr)}%) were rejected, {iv} reached assessment/interview and 0 produced offers.")
    findings.append("Sponsorship: on-site international roles without stated visa support are a likely cause of silent rejections when you need sponsorship (inference, not measured); EVA now requires visa evidence before applying.")
    return {"sent": len(sent), "not_sent": len(rows) - len(sent), "families": dict(fam.most_common()), "excluded_country": len(india),
            "engineering_titles": len(eng), "by_month": dict(sorted(by_month.items())), "findings": findings,
            "note": "Counts from your application history; reasons for individual rejections are not known unless employers stated them."}
