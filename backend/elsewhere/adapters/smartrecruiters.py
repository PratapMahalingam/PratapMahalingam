from .base import *
import datetime as dt

class SmartRecruitersAdapter(Adapter):
    ats = "smartrecruiters"
    capabilities = Capabilities(discovery=True, tested=("discovery_parse", "incremental_detail_fetch"))
    partial_listing = True   # only recent postings are fetched, so absence from a scan does not mean a vacancy closed
    API = "https://api.smartrecruiters.com/v1/companies/{b}/postings"
    def list_url(self, board): return self.API.format(b=board) + "?limit=100"
    def detect(self, url):
        m = re.search(r"(?:jobs|careers)\.smartrecruiters\.com/([\w%-]+)", url) or re.search(r"api\.smartrecruiters\.com/v1/companies/([\w%-]+)", url)
        return m.group(1) if m else None
    def fetch(self, board, get, known, max_age_days=14):
        cutoff = dt.datetime.now(dt.timezone.utc).replace(tzinfo=None) - dt.timedelta(days=max_age_days)
        out, offset = [], 0
        while True:                                   # list is newest-first, so stop at the cutoff
            page = get(f"{self.API.format(b=board)}?limit=100&offset={offset}"); items = page.get("content", [])
            stop = False
            for p in items:
                rel = parse_dt(p.get("releasedDate"))
                if rel and rel < cutoff: stop = True; break
                if p["id"] in known: out.append(RawJob(external_id=p["id"], title=p["name"], location=None, description="", job_url="", apply_url=None, unchanged=True)); continue
                out.append(self.parse_detail(get(p["ref"])))
            offset += 100
            if stop or not items or offset >= page.get("totalFound", 0) or offset > 2000: break
        return out
    def parse_detail(self, d) -> RawJob:
        loc = d.get("location") or {}; secs = (d.get("jobAd") or {}).get("sections") or {}
        desc = "\n\n".join(f"{s.get('title','')}\n{html_to_text(s.get('text'))}" for s in secs.values() if s)
        comp = d.get("compensation") or {}
        sal = f"{comp.get('min')}-{comp.get('max')} {comp.get('currency')}" if comp.get("min") is not None else None
        return RawJob(external_id=d["id"], title=d["name"].strip(), location=loc.get("fullLocation"), description=desc, job_url=d.get("postingUrl") or "", apply_url=d.get("applyUrl"),
            posted_at=parse_dt(d.get("releasedDate")), employment_type=(d.get("typeOfEmployment") or {}).get("label"), remote=loc.get("remote"),
            country=guess_country(loc.get("fullLocation"), (loc.get("country") or "").upper() or None), salary_text=sal,
            experience_level=(d.get("experienceLevel") or {}).get("id"), extra={"refNumber": d.get("refNumber")})
    def parse(self, payload, board):   # fixture form: {"list":..., "details":[...]}
        return [self.parse_detail(d) for d in payload["details"]]
