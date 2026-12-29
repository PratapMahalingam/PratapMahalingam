"""EVA Scholar: turn official programme pages into evidence-backed opportunity records.

Discovery (web search, page fetch) happens in the Claude session through Firecrawl or httpx; sites that refuse automated access
(403/anti-bot) are skipped, never evaded. This module is deterministic: it extracts facts with the sentence they come from.
"""
from __future__ import annotations
import datetime as dt, json, re
from urllib.parse import urlparse
from sqlalchemy import select
from elsewhere import services as S
from . import models as E, scoring as SC, kb as KB

MONTHS = {m: i for i, m in enumerate(["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"], 1)}
_MON = r"(january|february|march|april|may|june|july|august|september|october|november|december)"
DATE_PATTERNS = [re.compile(_MON + r"\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d\d)", re.I), re.compile(r"(\d{1,2})(?:st|nd|rd|th)?\s+" + _MON + r",?\s+(20\d\d)", re.I),
                 re.compile(r"(20\d\d)-(\d\d)-(\d\d)")]
DEADLINE_CTX = re.compile(r"[^\n.]{0,120}(?:deadline|applications? close|closing date|apply by|apply before|last date)[^\n.]{0,120}", re.I)
FUND = [("salaried", r"(?:gross |monthly |annual )?salary|employment contract|employed (?:as|by) the university|paid position|salaried"),
        ("fully_funded", r"fully[- ]funded|guaranteed funding|funding (?:is )?guaranteed|tax-free scholarship|full scholarship|tuition (?:fee )?waiver and (?:a )?stipend|stipend of"),
        ("partial", r"partial(?:ly)? fund|tuition fee waiver"),
        ("self_funded", r"self[- ]funded|no funding (?:is )?available")]
POSITIONS = re.compile(r"(?:available positions|positions?)\s*[:\-]?\s*\**\s*(\d{1,3})\b|\b(\d{1,3}|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen)\s+(?:fully[- ]funded\s+|funded\s+|salaried\s+)?(?:phd|doctoral|research)\s+(?:positions|fellowships|students|candidates|scholarships)", re.I)
WORDS = {"two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "twelve": 12, "fifteen": 15}
COUNTRY_BY_TLD = {"se": "Sweden", "no": "Norway", "dk": "Denmark", "fi": "Finland", "nl": "Netherlands", "de": "Germany", "ch": "Switzerland", "at": "Austria",
                  "ie": "Ireland", "lu": "Luxembourg", "be": "Belgium", "fr": "France", "es": "Spain", "it": "Italy", "pt": "Portugal", "sg": "Singapore",
                  "my": "Malaysia", "au": "Australia", "ae": "United Arab Emirates", "uk": "United Kingdom", "ee": "Estonia", "is": "Iceland"}
ORG_BY_HOST = {"hhs.se": "Stockholm School of Economics", "uis.no": "University of Stavanger", "uib.no": "University of Bergen", "cbs.dk": "Copenhagen Business School"}

def parse_date(text: str) -> dt.datetime | None:
    for rx in DATE_PATTERNS:
        m = rx.search(text)
        if not m: continue
        g = m.groups()
        try:
            if rx is DATE_PATTERNS[0]: return dt.datetime(int(g[2]), MONTHS[g[0].lower()], int(g[1]), 23, 59)
            if rx is DATE_PATTERNS[1]: return dt.datetime(int(g[2]), MONTHS[g[1].lower()], int(g[0]), 23, 59)
            return dt.datetime(int(g[0]), int(g[1]), int(g[2]), 23, 59)
        except (ValueError, KeyError): continue
    return None

def find_deadline(md: str, now: dt.datetime) -> tuple[dt.datetime | None, str | None]:
    """The first dated sentence that talks about a deadline; a bare month+day after 'deadline' gets the next such date."""
    for m in DEADLINE_CTX.finditer(md):
        ctx = m.group(0); d = parse_date(ctx)
        if not d:
            mm = re.search(_MON + r"\s+(\d{1,2})|(\d{1,2})\s+" + _MON, ctx, re.I)
            if mm:
                mon = (mm.group(1) or mm.group(4)).lower(); day = int(mm.group(2) or mm.group(3))
                d = dt.datetime(now.year, MONTHS[mon], day, 23, 59)
                if d < now - dt.timedelta(days=1): d = d.replace(year=now.year + 1)
        if d: return d, ctx.strip()
    return None, None

def extract(url: str, md: str, now: dt.datetime | None = None) -> dict:
    now = now or dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)
    host = (urlparse(url).hostname or "").removeprefix("www.")
    title = next((ln.lstrip("# ").strip() for ln in md.splitlines() if ln.startswith("# ")), None) or host
    funding, fev = "unknown", None
    for kind, rx in FUND:
        m = re.search(r"[^\n.]{0,140}(?:" + rx + r")[^\n.]{0,160}", md, re.I)
        if m: funding, fev = kind, m.group(0).strip(); break
    pos = None
    for m in POSITIONS.finditer(md):
        v = m.group(1) or m.group(2); pos = int(v) if v.isdigit() else WORDS.get(v.lower()); break
    deadline, dctx = find_deadline(md, now)
    kind = "phd" if re.search(r"\bph\.?d|doctoral|doctorate", md, re.I) else "masters" if re.search(r"master'?s programme|msc\b|joint master", md, re.I) else "fellowship"
    tld = host.rsplit(".", 1)[-1]
    return {"url": url, "title": title[:480], "organisation": ORG_BY_HOST.get(".".join(host.split(".")[-2:]), host), "country": COUNTRY_BY_TLD.get(tld),
            "kind": kind, "funding": funding, "funding_evidence": fev, "positions": pos, "deadline": deadline, "deadline_evidence": dctx, "description": md[:20000]}

def upsert(s, rec: dict, source: str, kb: dict | None = None, now: dt.datetime | None = None) -> E.Opportunity:
    kb = kb or {}
    key = f"{source}:{rec['url'].split('#')[0].rstrip('/')}"
    fp = S.fingerprint(rec.get("organisation") or "", rec["title"], rec.get("country"), None)
    o = s.scalar(select(E.Opportunity).where(E.Opportunity.key == key))
    if o is None:
        o = E.Opportunity(key=key, fingerprint=fp, kind=rec["kind"], source=source, title=rec["title"], url=rec["url"]); s.add(o)
        dup = s.scalar(select(E.Opportunity).where(E.Opportunity.fingerprint == fp, E.Opportunity.key != key))
        if dup: o.status = "duplicate"
    for f in ("title", "organisation", "country", "description", "deadline", "funding", "funding_evidence", "positions", "kind"):
        v = rec.get(f)
        if v is not None: setattr(o, f, v)
    o.last_seen = now or dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)
    res = SC.classify_academic({"title": o.title, "description": o.description, "deadline": o.deadline, "funding": o.funding, "kind": o.kind,
                                "source": "university" if source == "official" else source, "organisation": o.organisation, "positions": o.positions}, kb, now)
    gem, why = SC.hidden_gem({"title": o.title, "description": o.description, "funding": o.funding, "positions": o.positions, "organisation": o.organisation}, res)
    o.classification = res["classification"]; o.scores = {**res["scores"], "priority": res["priority"]}; o.industries = res["industries"]
    o.reasons = {"decision": res["reasons"], "hidden_gem": why, "funding_evidence": o.funding_evidence, "deadline_evidence": rec.get("deadline_evidence"), "disclaimer": res["disclaimer"]}
    o.hidden_gem = gem
    if res["classification"] == "expired": o.status = "expired"
    s.flush(); return o

def ingest(s, items: list[dict], source: str = "official", merge_by_org: bool = True, now: dt.datetime | None = None) -> list[E.Opportunity]:
    """Items: [{url, markdown, group?}]. Pages sharing a `group` (e.g. a programme page + its admissions page) are merged into one record."""
    kb = {}
    try: kb = KB.load_kb()
    except FileNotFoundError: pass
    groups: dict[str, list[dict]] = {}
    for it in items:
        if not it.get("markdown"): continue
        groups.setdefault(it.get("group") or it["url"], []).append(it)
    out = []
    for g, pages in groups.items():
        recs = [extract(p["url"], p["markdown"], now) for p in pages]
        base = dict(recs[0])
        for r in recs[1:]:
            for k, v in r.items():
                if k == "description": base[k] = (base[k] + "\n\n" + v)[:30000]
                elif base.get(k) in (None, "unknown") and v not in (None, "unknown"): base[k] = v
        out.append(upsert(s, base, source, kb, now))
    return out
