"""Recruiter inbox: ingest RFC822 messages (from .eml import or an authorised mailbox connector), classify, match to applications, move stages forward only.
Nothing here sends email. Drafts are stored for the user to review."""
from __future__ import annotations
import datetime as dt, email, re
from email import policy as epolicy
from email.utils import parseaddr, parsedate_to_datetime
from sqlalchemy import select
from . import models as M
from .policy import audit

CATS = [  # (category, regex); evaluated together, precedence below
 ("offer", r"pleased to offer|offer of employment|offer letter|we(?:'d| would) like to offer you|extend (?:you )?an offer"),
 ("rejection", r"unfortunately|not (?:be )?(?:moving|proceeding) forward|decided to (?:move forward|proceed|pursue) with (?:other|another)|will not be proceeding|position has been filled|regret to inform|other candidates"),
 ("interview", r"interview|schedule a (?:call|chat|conversation)|invite you to|your availability|phone screen|video call|assessment"),
 ("confirmation", r"thank you for (?:applying|your application|your interest)|we(?:'ve| have) received your application|application (?:has been )?received|successfully submitted"),
]
PRECEDENCE = ["offer", "rejection", "interview", "confirmation"]
RANK_OK = {"submitted": {"interviewing", "rejected", "offer"}, "no_response": {"interviewing", "rejected", "offer"}, "interviewing": {"rejected", "offer"},
           "rejected": {"offer"}, "offer": set(), "submission_uncertain": {"submitted"}}

def classify(subject: str, body: str) -> tuple[str, bool]:
    text = f"{subject}\n{body}".lower(); hits = [c for c, rx in CATS if re.search(rx, text)]
    if not hits: return "other", False
    top = next(c for c in PRECEDENCE if c in hits)
    # mixed signals (e.g. rejection wording inside an interview invite) -> not confident, never auto-moves a stage
    confident = len(hits) == 1 or (hits == ["interview", "confirmation"] or hits == ["rejection", "confirmation"] or hits == ["offer", "confirmation"])
    return top, confident

def parse_raw(raw: bytes | str) -> dict:
    msg = email.message_from_bytes(raw if isinstance(raw, bytes) else raw.encode(), policy=epolicy.default)
    body = msg.get_body(preferencelist=("plain", "html")); text = body.get_content() if body else ""
    if body and body.get_content_type() == "text/html": text = re.sub(r"<[^>]+>", " ", text)
    try: when = parsedate_to_datetime(msg["Date"]).astimezone(dt.timezone.utc).replace(tzinfo=None) if msg["Date"] else M.now()
    except Exception: when = M.now()
    refs = (msg["References"] or "").split()
    return {"message_id": (msg["Message-ID"] or f"nomid-{hash(text)}").strip(), "in_reply_to": (msg["In-Reply-To"] or "").strip() or None,
            "thread_key": refs[0] if refs else None, "sender": parseaddr(msg["From"] or "")[1].lower(), "subject": str(msg["Subject"] or ""), "body": re.sub(r"\s+", " ", text).strip()[:20000], "received_at": when}

def match_application(s, m: dict) -> tuple[M.Application | None, str | None]:
    apps = list(s.scalars(select(M.Application)))
    for key in (m["in_reply_to"], m["thread_key"]):                       # 1) thread linkage
        if key:
            prev = s.scalar(select(M.EmailMessage).where(M.EmailMessage.message_id == key, M.EmailMessage.application_id.is_not(None)))
            if prev: return s.get(M.Application, prev.application_id), "thread"
    text = f"{m['subject']} {m['body']}".lower()
    for a in apps:                                                         # 2) vacancy id in the message
        ext = a.job.canonical_key.split(":", 2)[2].lower(); 
        if len(ext) >= 5 and ext in text: return a, "job_id"
    dom = m["sender"].split("@")[-1]
    by_co = [a for a in apps if _co_in(a.job.company.name, text, dom)]
    if len(by_co) == 1: return by_co[0], "company_unique"
    if len(by_co) > 1:
        by_title = [a for a in by_co if a.job.title.lower() in text]
        if len(by_title) == 1: return by_title[0], "company_title"
    return None, None

def _co_in(name, text, sender_domain):
    n = re.sub(r"[^a-z0-9]", "", name.lower())
    return len(n) >= 3 and (n in re.sub(r"[^a-z0-9]", "", sender_domain) or re.search(r"\b" + re.escape(name.lower()) + r"\b", text) is not None)

def ingest(s, raw: bytes | str, actor="inbox") -> M.EmailMessage:
    m = parse_raw(raw)
    ex = s.scalar(select(M.EmailMessage).where(M.EmailMessage.message_id == m["message_id"]))
    if ex: return ex                                                       # idempotent
    cat, conf = classify(m["subject"], m["body"]); app, basis = match_application(s, m)
    msg = M.EmailMessage(**m, category=cat, application_id=app.id if app else None, match_basis=basis, confident=bool(conf and app and basis in ("thread", "job_id", "company_unique", "company_title")))
    s.add(msg); s.flush()
    if msg.confident and app:
        nxt = {"interview": "interviewing", "rejection": "rejected", "offer": "offer", "confirmation": "submitted"}.get(cat)
        if nxt and nxt in RANK_OK.get(app.state, set()):
            if nxt == "submitted" and not s.scalar(select(M.Receipt.id).where(M.Receipt.application_id == app.id)):
                s.add(M.Receipt(application_id=app.id, payload={"source": "confirmation email", "from": m["sender"]}, confirmation_text=m["subject"][:300]))
            audit(s, actor, "stage_moved_by_email", application_id=app.id, frm=app.state, to=nxt, basis=basis); app.state = nxt
    if cat in ("interview", "offer", "rejection") and app: msg.draft_reply = draft_reply(cat, m, app)
    return msg

def draft_reply(cat: str, m: dict, app: M.Application) -> str:
    """Drafts contain only placeholders for anything personal (availability, decisions). They are never sent by the system."""
    first = (m["sender"].split("@")[0].split(".")[0] or "there").title()
    if cat == "interview": return f"Hello {first},\n\nThank you for the invitation to interview for the {app.job.title} role. I would be glad to proceed. My availability is: [YOUR AVAILABILITY].\n\nKind regards,\n[YOUR NAME]"
    if cat == "offer": return f"Hello {first},\n\nThank you for the offer for the {app.job.title} role. I would like to review the details and will respond by [YOUR DATE]. Could you confirm the next steps and the relocation and visa support included?\n\nKind regards,\n[YOUR NAME]"
    return f"Hello {first},\n\nThank you for letting me know about the {app.job.title} role. I would appreciate any feedback you can share and would like to be considered for future openings.\n\nKind regards,\n[YOUR NAME]"

def follow_ups_due(s, days: int = 14, now: dt.datetime | None = None) -> list[dict]:
    now = now or M.now(); out = []
    for a in s.scalars(select(M.Application).where(M.Application.state == "submitted")):
        if now - a.updated_at < dt.timedelta(days=days): continue
        if s.scalar(select(M.EmailMessage.id).where(M.EmailMessage.application_id == a.id, M.EmailMessage.category.in_(["interview", "rejection", "offer"]))): continue
        out.append({"application_id": a.id, "company": a.job.company.name, "title": a.job.title, "submitted_days_ago": (now - a.updated_at).days})
    return out
