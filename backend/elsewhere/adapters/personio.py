from __future__ import annotations
import xml.etree.ElementTree as ET
from .base import *

class PersonioAdapter(Adapter):
    """Personio public XML job feed (official, keyless; the employer must enable it under Settings > Recruiting > Career page).
    Board = tenant subdomain ("vivid" for vivid.jobs.personio.de; "name.com" for name.jobs.personio.com).
    Fixture tests/fixtures/personio_vivid.xml is a trimmed LIVE capture (2026-12-10), not hand-written."""
    ats = "personio"
    capabilities = Capabilities(discovery=True, tested=("discovery_parse",))
    def _host(self, board): return f"{board[:-4]}.jobs.personio.com" if board.endswith(".com") else f"{board}.jobs.personio.de"
    def list_url(self, board): return f"https://{self._host(board)}/xml?language=en"
    def detect(self, url):
        m = re.search(r"([\w-]+)\.jobs\.personio\.(de|com)", url)
        return None if not m else (m.group(1) if m.group(2) == "de" else f"{m.group(1)}.com")
    def parse(self, payload, board):
        root = ET.fromstring(payload.encode() if isinstance(payload, str) else payload)
        out = []
        for p in root.iter("position"):
            t = lambda tag: (p.findtext(tag) or "").strip()
            pid, name = t("id"), t("name")
            if not pid or not name: continue
            office = t("office"); extra_offices = [o.text.strip() for o in p.findall("additionalOffices/office") if o.text]
            loc = ", ".join([x for x in [office, *extra_offices] if x]) or None
            desc = html_to_text(t("jobDescriptionCombined")) or "\n\n".join(
                f"{d.findtext('name','').strip()}\n{html_to_text(d.findtext('value'))}" for d in p.findall("jobDescriptions/jobDescription"))
            url = t("applyUrl") or f"https://{self._host(board)}/job/{pid}"
            sched, etype = t("schedule"), t("employmentType")
            out.append(RawJob(external_id=pid, title=name, location=loc, description=desc, job_url=url, apply_url=url,
                posted_at=parse_dt(t("createdAt")), employment_type=", ".join(x for x in (etype, sched) if x) or None,
                remote=True if office.lower() == "remote" else None, country=guess_country(loc), salary_text=t("salaryInformation") or None,
                extra={"department": t("department"), "seniority": t("seniority"), "yearsOfExperience": t("yearsOfExperience")}))
        return out
