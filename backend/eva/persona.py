"""EVA's conversational layer. Deterministic intents over stored data; anything unmatched falls back to the Elsewhere assistant.
EVA never re-enables automation or grants a mandate from chat, and never reports work it cannot see in the database."""
from __future__ import annotations
import datetime as dt, re
from sqlalchemy import select, func
from elsewhere import models as M, services as S, assistant, interview, mandates as MD
from . import models as E

def _now(): return dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)

def handle(s, cand, text: str) -> dict:
    t = text.lower().strip()
    if re.search(r"\b(pause|stop)\b.*\b(all|everything|eva|apply|applications)\b|emergency stop", t):
        S.pause_all(s, True, "eva-chat"); MD.revoke_all(s, "eva-chat")
        return {"reply": "Done. Emergency stop is on and the standing mandate is revoked. Nothing will be submitted until you turn it back on yourself."}
    if re.search(r"what (?:have|did) you (?:done|do)|today|since yesterday", t):
        acts = s.scalars(select(E.Activity).where(E.Activity.at >= _now() - dt.timedelta(days=1)).order_by(E.Activity.at)).all()
        if not acts: return {"reply": "Nothing has run in the last 24 hours. The next scheduled cycle will scan, classify and prepare."}
        return {"reply": "Last 24 hours:\n" + "\n".join(f"- {a.agent}: {a.summary}" + ("" if a.ok else " (failed)") for a in acts)}
    if re.search(r"hidden|gem", t):
        gems = s.scalars(select(E.Opportunity).where(E.Opportunity.hidden_gem == True, E.Opportunity.status != "expired")).all()  # noqa
        if not gems: return {"reply": "No hidden gems verified yet. I only call something a gem when it is funded and the page states at least three accessibility facts."}
        return {"reply": "\n".join(f"- {o.title} ({o.organisation}){f', deadline {o.deadline:%d %b %Y}' if o.deadline else ''}: " + "; ".join((o.reasons or {}).get("hidden_gem", [])[:3]) for o in gems),
                "results": [{"title": o.title, "url": o.url} for o in gems]}
    if re.search(r"which (?:phd|programme|program|master)|phd", t):
        rows = s.scalars(select(E.Opportunity).where(E.Opportunity.kind != "job", E.Opportunity.classification.notin_(("ineligible", "expired")))).all()
        rows.sort(key=lambda o: -(o.scores or {}).get("priority", 0))
        if not rows: return {"reply": "No academic opportunity has passed verification yet."}
        return {"reply": "Ranked by fit and value (not chance of admission):\n" + "\n".join(f"- [{o.scores.get('priority', 0)}] {o.title}, {o.organisation}: {o.classification}; " + "; ".join((o.reasons or {}).get("decision", [])[:2]) for o in rows[:6])}
    if re.search(r"why .*reject|rejection", t):
        rej = s.scalar(select(func.count()).select_from(E.ExternalApplication).where(E.ExternalApplication.outcome == "rejected"))
        return {"reply": f"I have {rej or 0} rejections on record. Employers rarely state reasons, so I cannot tell you why any single one happened. "
                         "Patterns I can show from your history: share of roles in excluded countries, engineering-titled roles and roles without confirmed sponsorship. Ask for 'history analysis'."}
    if re.search(r"show (?:my )?applications|application status", t):
        rows = s.scalars(select(M.Application).order_by(M.Application.updated_at.desc()).limit(20)).all()
        return {"reply": "\n".join(f"- #{a.id} {a.job.company.name}: {a.job.title} [{a.state}]" for a in rows) or "No applications yet."}
    m = re.search(r"prepare (?:me )?(?:for )?(?:the )?interview(?: (?:at|with|for) (.+))?", t)
    if m:
        name = (m.group(1) or "").strip()
        a = next((a for a in s.scalars(select(M.Application).where(M.Application.state.in_(("interviewing", "submitted")))) if name and name in a.job.company.name.lower()), None)
        if not a: return {"reply": "Tell me which company. I build the pack from the actual vacancy text and your verified profile."}
        return {"reply": f"Interview pack for {a.job.company.name} ready.", "pack": interview.prep_pack(s, cand, a.job)}
    return assistant.handle(s, cand, text)
