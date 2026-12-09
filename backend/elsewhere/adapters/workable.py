from .base import *

class WorkableAdapter(Adapter):
    ats = "workable"
    capabilities = Capabilities(discovery=True, tested=("discovery_parse",))
    def list_url(self, board): return f"https://apply.workable.com/api/v1/widget/accounts/{board}?details=true"
    def detect(self, url):
        m = re.search(r"apply\.workable\.com/(?!j/|api/)([\w-]+)", url) or re.search(r"widget/accounts/([\w-]+)", url)
        return m.group(1) if m else None
    def parse(self, payload, board):
        out = []
        for j in payload.get("jobs", []):
            loc = ", ".join(x for x in [j.get("city"), j.get("state"), j.get("country")] if x)
            out.append(RawJob(external_id=j["shortcode"], title=j["title"].strip(), location=loc or None, description=html_to_text(j.get("description")),
                job_url=j["url"], apply_url=j.get("application_url"), posted_at=parse_dt(j.get("published_on") or j.get("created_at")),
                employment_type=j.get("employment_type"), remote=j.get("telecommuting"), country=j.get("country") or guess_country(loc)))
        return out
