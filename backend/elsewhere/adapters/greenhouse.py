from .base import *
class GreenhouseAdapter(Adapter):
    ats = "greenhouse"
    capabilities = Capabilities(discovery=True, tested=("discovery_parse",))
    def list_url(self, board): return f"https://boards-api.greenhouse.io/v1/boards/{board}/jobs?content=true"
    def detect(self, url):
        m = re.search(r"(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io/([\w-]+)", url) or re.search(r"boards-api\.greenhouse\.io/v1/boards/([\w-]+)", url)
        return m.group(1) if m else None
    def parse(self, payload, board):
        out = []
        for j in payload.get("jobs", []):
            loc = (j.get("location") or {}).get("name")
            out.append(RawJob(external_id=str(j["id"]), title=j["title"].strip(), location=loc,
                description=html_to_text(j.get("content")), job_url=j["absolute_url"], apply_url=j["absolute_url"],
                posted_at=parse_dt(j.get("first_published") or j.get("updated_at")), country=guess_country(loc),
                remote=("remote" in loc.lower()) if loc else None, extra={"requisition_id": j.get("requisition_id")}))
        return out
