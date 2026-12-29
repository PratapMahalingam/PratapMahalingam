from __future__ import annotations
import datetime as dt, html, re
from dataclasses import dataclass, field
from bs4 import BeautifulSoup

@dataclass
class RawJob:
    external_id: str
    title: str
    location: str | None
    description: str
    job_url: str
    apply_url: str | None
    posted_at: dt.datetime | None = None
    employment_type: str | None = None
    remote: bool | None = None
    country: str | None = None
    salary_text: str | None = None
    extra: dict = field(default_factory=dict)
    experience_level: str | None = None   # structured level when the ATS provides one
    unchanged: bool = False                # incremental scan: already stored, details not re-fetched

@dataclass
class Capabilities:
    """Honest per-adapter capability flags. `tested` lists capabilities proven by passing tests only."""
    discovery: bool = False
    autofill: bool = False
    submission: bool = False
    manual_intervention_required: bool = True
    tested: tuple = ()

class Adapter:
    ats = "unknown"
    capabilities = Capabilities()
    def list_url(self, board: str) -> str: raise NotImplementedError
    def parse(self, payload, board: str) -> list[RawJob]: raise NotImplementedError
    def detect(self, url: str) -> str | None: raise NotImplementedError
    def fetch(self, board: str, get, known: set[str], max_age_days: int = 14) -> list[RawJob]:
        """Default: one list call. Adapters needing pagination/detail calls override this. `get(url)` returns parsed JSON."""
        return self.parse(get(self.list_url(board)), board)

def html_to_text(s: str | None) -> str:
    if not s: return ""
    s = html.unescape(s)  # Greenhouse returns entity-escaped HTML
    soup = BeautifulSoup(s, "lxml")
    for br in soup.find_all(["br", "p", "li", "h1", "h2", "h3", "div"]):
        br.append("\n")
    return re.sub(r"\n\s*\n+", "\n\n", soup.get_text()).strip()

def parse_dt(s) -> dt.datetime | None:
    if s is None or s == "": return None
    try:
        if isinstance(s, (int, float)) or str(s).isdigit():
            return dt.datetime.fromtimestamp(int(s) / 1000, dt.timezone.utc).replace(tzinfo=None)
        d = dt.datetime.fromisoformat(str(s).replace("Z", "+00:00"))
        if d.tzinfo: d = d.astimezone(dt.timezone.utc).replace(tzinfo=None)
        return d
    except ValueError:
        return None

_CC = {"US":"United States","GB":"United Kingdom","IN":"India","SG":"Singapore","AE":"United Arab Emirates","DE":"Germany","FR":"France","CA":"Canada","AU":"Australia","IE":"Ireland","NL":"Netherlands","JP":"Japan","BR":"Brazil","MX":"Mexico","ES":"Spain","SE":"Sweden","CH":"Switzerland"}
_HINTS = {"india":"India","bengaluru":"India","bangalore":"India","mumbai":"India","hyderabad":"India","chennai":"India","pune":"India","gurgaon":"India","gurugram":"India","delhi":"India","noida":"India",
 "united states":"United States","usa":"United States","u.s.":"United States","new york":"United States","san francisco":"United States","seattle":"United States","austin":"United States","remote - us":"United States",
 "london":"United Kingdom","united kingdom":"United Kingdom","uk":"United Kingdom","dublin":"Ireland","ireland":"Ireland","singapore":"Singapore","dubai":"United Arab Emirates","abu dhabi":"United Arab Emirates","uae":"United Arab Emirates",
 "berlin":"Germany","germany":"Germany","paris":"France","amsterdam":"Netherlands","toronto":"Canada","canada":"Canada","sydney":"Australia","australia":"Australia","tokyo":"Japan","japan":"Japan","madrid":"Spain","stockholm":"Sweden","zurich":"Switzerland"}

for _k, _v in {"austria":"Austria","vienna":"Austria","belgium":"Belgium","brussels":"Belgium","greece":"Greece","athens":"Greece","portugal":"Portugal","lisbon":"Portugal",
    "cyprus":"Cyprus","limassol":"Cyprus","barcelona":"Spain","spain":"Spain","poland":"Poland","warsaw":"Poland","switzerland":"Switzerland","zurich":"Switzerland",
    "italy":"Italy","milan":"Italy","sweden":"Sweden","stockholm":"Sweden","denmark":"Denmark","copenhagen":"Denmark","finland":"Finland","helsinki":"Finland","norway":"Norway","oslo":"Norway",
    "luxembourg":"Luxembourg","munich":"Germany","frankfurt":"Germany","hamburg":"Germany","cologne":"Germany","lisboa":"Portugal"}.items():
    _HINTS.setdefault(_k, _v)

def guess_country(location: str | None, code: str | None = None) -> str | None:
    if code and code.upper() in _CC: return _CC[code.upper()]
    if code and len(code) > 3: return code
    if not location: return None
    low = location.lower()
    for k, v in _HINTS.items():
        if re.search(r"(?<![a-z])" + re.escape(k) + r"(?![a-z])", low): return v
    if re.search(r",\s*(CA|NY|TX|WA|MA|IL|CO|GA|FL|VA|DC)\b", location): return "United States"
    return None
