from .base import *
class AshbyAdapter(Adapter):
    ats = "ashby"
    capabilities = Capabilities(discovery=True, tested=("discovery_parse",))
    def list_url(self, board): return f"https://api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true"
    def detect(self, url):
        m = re.search(r"jobs\.ashbyhq\.com/([\w.%-]+)", url) or re.search(r"posting-api/job-board/([\w.%-]+)", url)
        return m.group(1) if m else None
    def parse(self, payload, board):
        out = []
        for j in payload.get("jobs", []):
            if j.get("isListed") is False: continue
            code = ((j.get("address") or {}).get("postalAddress") or {}).get("addressCountry")
            comp = (j.get("compensation") or {}).get("compensationTierSummary")
            out.append(RawJob(external_id=j["id"], title=j["title"].strip(), location=j.get("location"),
                description=j.get("descriptionPlain") or html_to_text(j.get("descriptionHtml")),
                job_url=j["jobUrl"], apply_url=j.get("applyUrl"), posted_at=parse_dt(j.get("publishedAt")),
                employment_type=j.get("employmentType"), remote=j.get("isRemote"),
                country=guess_country(j.get("location"), code if code and len(code) == 2 else None) or (code if code and len(code) > 3 else None),
                salary_text=comp))
        return out
