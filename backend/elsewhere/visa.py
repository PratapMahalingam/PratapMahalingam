"""Rule-based immigration eligibility classifier.

Every verdict carries the exact employer sentence, the source URL and a confidence. The classifier never
infers sponsorship from relocation, from the employer's global reputation, or from international advertising.
"""
from __future__ import annotations
import re, datetime as dt
from dataclasses import dataclass, field, asdict

# visa classes
SPONSORSHIP_CONFIRMED = "visa_sponsorship_confirmed"
WORK_PERMIT_CONFIRMED = "work_permit_assistance_confirmed"
INTL_REMOTE = "international_remote_supported"
GENERAL_UNCONFIRMED = "employer_generally_sponsors_role_unconfirmed"
SPONSORSHIP_UNAVAILABLE = "sponsorship_unavailable"
LOCAL_AUTH_REQUIRED = "local_work_authorisation_required"
UNKNOWN = "eligibility_unknown"
CONFLICT = "conflicting_statements"
# relocation classes
RELOC_CONFIRMED = "relocation_confirmed"
RELOC_UNAVAILABLE = "relocation_unavailable"
RELOC_NONE = "relocation_not_stated"

@dataclass
class Evidence:
    quote: str
    kind: str
    source_url: str
    confidence: float

@dataclass
class VisaResult:
    visa_class: str
    relocation_class: str
    label: str
    evidence: list[Evidence] = field(default_factory=list)
    confidence: float = 0.0
    verified_at: str = ""
    def to_dict(self): return asdict(self)

_NEG_SPONSOR = re.compile(r"""(
  (unable|not\ able|cannot|can't|can\ not|won't|will\ not|do(?:es)?\ not|don't|doesn't|not\ (?:going|willing|prepared|in\ a\ position))\ (?:to\ )?(?:\w+\ ){0,3}?(?:sponsor|provide\ (?:visa|work)|offer\ (?:visa|work)|support\ (?:visa|work))
 |no\ (?:visa\s+|work\s+(?:visa|permit)\s+)?sponsorship
 |sponsorship\ (?:is\ |are\ )?(?:not|un)\ ?(?:available|provided|offered|possible)
 |(?:permit|visa|authori[sz]ation)s?\ (?:assistance\ |support\ |sponsorship\ )?(?:is\ |are\ )?(?:not|un)\ ?(?:available|provided|offered|possible)
 |not\ (?:currently\ |able\ to\ )?sponsor(?:ing|s)?\b
 |not\ (?:eligible|available)\ for\ (?:visa\ )?sponsorship
 |(?:without|not\ requir\w+|no\ need\ for)\ (?:visa\ |employer\ )?sponsor(?:ship|ing)
 |not\ (?:offer|provide)\w*\ (?:visa|immigration)
)""", re.I | re.X)
_AUTH_REQ = re.compile(r"""(
  (?:must|need\ to|required\ to|should)\ (?:have|hold|possess|be\ (?:legally\ )?(?:authori[sz]ed|eligible|entitled))[^.]{0,60}(?:right|authori[sz]ation|authori[sz]ed|eligible|permit|entitled)\ (?:to\ )?work
 |(?:authori[sz]ed|eligible|entitled|legally\ able)\ to\ work\ in
 |(?:existing|current|valid)\ (?:right|authori[sz]ation|permit)\ to\ work
 |right\ to\ work\ in
 |(?:citizen|permanent\ resident|green\ card)
 |security\ clearance
)""", re.I | re.X)
_POS_SPONSOR = re.compile(r"""(
  (?:we|company|employer)\ (?:will\ |can\ |may\ |do\ |are\ (?:able|happy|willing)\ to\ |also\ )?(?:offer|provide|support|sponsor|assist)\w*\ (?:\w+\ ){0,3}?(?:visa|sponsorship|immigration)
 |visa\ (?:sponsorship|support|assistance)\ (?:is\ |are\ |will\ be\ )?(?:available|provided|offered|included|supported)
 |sponsorship\ (?:is\ |are\ |will\ be\ )?(?:available|provided|offered)
 |(?:offer|provide|provides|offers)\w*\ (?:\w+\ ){0,2}visa\ sponsorship
 |will\ sponsor\ (?:your\ |a\ |the\ |an\ )?(?:\w+\ )?(?:visa|work)
 |sponsor(?:ing|s)?\ (?:your\ |a\ |the\ |an\ )?(?:work\ )?(?:visa|permit|h-?1b|skilled\ worker)
 |visa\ sponsorship\ (?:for\ )?(?:eligible|qualified|successful)
 |(?:skilled\ worker|h-?1b|blue\ card|employment\ pass|tier\ 2)\ (?:visa\ )?sponsorship
 |immigration\ (?:support|assistance)
)""", re.I | re.X)
_PERMIT = re.compile(r"work\s+permit|work\s+visa|employment\s+visa|work\s+authori[sz]ation\s+(?:support|assistance)", re.I)
_PERMIT_HELP = re.compile(r"assist|support|help|sponsor|arrange|process|facilitat", re.I)
_RELOC_POS = re.compile(r"""(
  relocation\ (?:assistance|support|package|allowance|bonus|benefits?|stipend|payment|budget|expenses|services|program|help)
 |(?:offer|provide|provides|offers|include|includes|covered)\w*\ (?:\w+\ ){0,3}relocation
 |relocation\ (?:is\ |will\ be\ )?(?:available|provided|offered|supported|covered)
 |(?:we|company)\ (?:will\ |can\ )?(?:help|assist|support)\ (?:\w+\ ){0,3}relocat
 |help(?:ing)?\ (?:you\ )?(?:to\ )?relocat
 |flights?\ and\ accommodation|accommodation\ (?:and|&)\ flights?
)""", re.I | re.X)
_RELOC_NEG = re.compile(r"(?:no|not\s+(?:offer|provide)\w*|unable\s+to\s+(?:offer|provide))\s+(?:\w+\s+){0,3}relocation|relocation\s+(?:assistance\s+|support\s+)?(?:is\s+)?not\s+(?:available|provided|offered)", re.I)
_INTL_REMOTE = re.compile(r"""(
  (?:you\ (?:can|may)\ )?work\ (?:remotely\ )?from\ (?:anywhere\ in\ the\ world|any\ country)|remote\ (?:anywhere|worldwide|globally|from\ any(?:where|\ country))
 |(?:open|available)\ to\ (?:candidates|applicants)\ (?:located\ |based\ |residing\ )?(?:in|from)\ (?:any|india|worldwide|all)
 |(?:hire|hiring)\ (?:remote(?:ly)?\ )?(?:in|across)\ (?:over\ |more\ than\ )?\d+\ countries
)""", re.I | re.X)
_QUESTION = re.compile(r"^\s*(?:do|will|are|have|would|can)\s+you\b|\?\s*$", re.I)  # screening-question text is not evidence

def split_sentences(text: str) -> list[str]:
    text = re.sub(r"[\r\t]+", " ", text)
    parts = re.split(r"(?<=[.!?])\s+|\n+|•|•|\s{2,}", text)
    return [re.sub(r"\s+", " ", p).strip() for p in parts if p and len(p.strip()) > 8]

def classify(description: str, source_url: str, company_visa_note: str | None = None) -> VisaResult:
    sents = split_sentences(description or "")
    ev: list[Evidence] = []
    pos, neg, auth, permit, rpos, rneg, remote = [], [], [], [], [], [], []
    for s in sents:
        if _QUESTION.search(s): continue
        q = s if len(s) <= 400 else s[:400] + "…"
        n = _NEG_SPONSOR.search(s)
        if n:
            neg.append(q); continue
        if _POS_SPONSOR.search(s): pos.append(q)
        elif _PERMIT.search(s) and _PERMIT_HELP.search(s) and not _AUTH_REQ.search(s): permit.append(q)
        if _AUTH_REQ.search(s): auth.append(q)
        if _RELOC_NEG.search(s): rneg.append(q)
        elif _RELOC_POS.search(s): rpos.append(q)
        if _INTL_REMOTE.search(s): remote.append(q)

    def add(lst, kind, conf):
        for q in lst[:2]: ev.append(Evidence(q, kind, source_url, conf))

    # relocation is independent of visa; never implies it
    if rpos and not rneg: reloc = RELOC_CONFIRMED; add(rpos, "relocation", 0.85)
    elif rneg and not rpos: reloc = RELOC_UNAVAILABLE; add(rneg, "relocation_negative", 0.85)
    elif rpos and rneg: reloc = RELOC_NONE; add(rpos + rneg, "relocation_conflict", 0.3)
    else: reloc = RELOC_NONE

    if pos and neg:
        visa, conf = CONFLICT, 0.3; add(pos, "sponsorship_positive", 0.5); add(neg, "sponsorship_negative", 0.5)
    elif neg:
        visa, conf = SPONSORSHIP_UNAVAILABLE, 0.9; add(neg, "sponsorship_negative", 0.9)
    elif pos:
        visa, conf = SPONSORSHIP_CONFIRMED, 0.85; add(pos, "sponsorship_positive", 0.85)
        if auth:  # sponsorship offered but existing authorisation also demanded: not a clean confirmation
            visa, conf = CONFLICT, 0.3; add(auth, "authorisation_mention_also_present", 0.4)
    elif permit:
        visa, conf = WORK_PERMIT_CONFIRMED, 0.75; add(permit, "work_permit_assistance", 0.75)
    elif auth:
        visa, conf = LOCAL_AUTH_REQUIRED, 0.8; add(auth, "authorisation_required", 0.8)
    elif remote:
        visa, conf = INTL_REMOTE, 0.6; add(remote, "international_remote", 0.6)
    elif company_visa_note:
        visa, conf = GENERAL_UNCONFIRMED, 0.4
        ev.append(Evidence(company_visa_note, "company_level_note", source_url, 0.4))
    else:
        visa, conf = UNKNOWN, 0.0
    if visa in (SPONSORSHIP_CONFIRMED, WORK_PERMIT_CONFIRMED) and reloc == RELOC_CONFIRMED: label = "visa_and_relocation_confirmed"
    elif visa in (LOCAL_AUTH_REQUIRED, SPONSORSHIP_UNAVAILABLE) and reloc == RELOC_CONFIRMED: label = visa + "+relocation_only"
    else: label = visa if visa != UNKNOWN or reloc == RELOC_NONE else "relocation_only_visa_unknown"
    if visa == UNKNOWN and reloc == RELOC_CONFIRMED: label = "relocation_only_visa_unknown"
    if reloc == RELOC_CONFIRMED and visa == UNKNOWN: conf = 0.85
    return VisaResult(visa, reloc, label, ev, conf, dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"))
