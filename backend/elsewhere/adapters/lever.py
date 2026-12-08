from .base import *
class LeverAdapter(Adapter):
    ats = "lever"
    capabilities = Capabilities(discovery=True, tested=("discovery_parse",))
    def list_url(self, board): return f"https://api.lever.co/v0/postings/{board}?mode=json"
    def detect(self, url):
        m = re.search(r"jobs(?:\.eu)?\.lever\.co/([\w-]+)", url) or re.search(r"api\.lever\.co/v0/postings/([\w-]+)", url)
        return m.group(1) if m else None
    def parse(self, payload, board):
        out = []
        for j in payload:
            cat = j.get("categories") or {}
            loc = cat.get("location")
            desc = j.get("descriptionPlain") or html_to_text(j.get("description"))
            for l in j.get("lists") or []:
                desc += f"\n\n{l.get('text','')}\n" + html_to_text(l.get("content"))
            desc += "\n\n" + (j.get("additionalPlain") or "")
            out.append(RawJob(external_id=j["id"], title=j["text"].strip(), location=loc, description=desc.strip(),
                job_url=j["hostedUrl"], apply_url=j.get("applyUrl"), posted_at=parse_dt(j.get("createdAt")),
                employment_type=cat.get("commitment"), remote=(j.get("workplaceType") == "remote") if j.get("workplaceType") else None,
                country=guess_country(loc, j.get("country")), extra={"workplaceType": j.get("workplaceType")}))
        return out
