"""Custom-career-page discovery via schema.org JobPosting JSON-LD, with SSRF guard and robots.txt compliance."""
from __future__ import annotations
import json, re, urllib.robotparser
from urllib.parse import urlparse, urljoin
import httpx
from bs4 import BeautifulSoup
from . import security
from .adapters.base import RawJob, html_to_text, parse_dt, guess_country

UA = "ElsewhereAI/0.1 (personal job-search agent)"

def _flatten(node):
    if isinstance(node, list):
        for n in node: yield from _flatten(n)
    elif isinstance(node, dict):
        if "@graph" in node: yield from _flatten(node["@graph"])
        yield node

def parse_jobposting(html: str, page_url: str) -> list[RawJob]:
    out = []
    for tag in BeautifulSoup(html, "lxml").find_all("script", type="application/ld+json"):
        try: data = json.loads(tag.string or "")
        except (json.JSONDecodeError, TypeError): continue
        for n in _flatten(data):
            t = n.get("@type"); 
            if not (t == "JobPosting" or (isinstance(t, list) and "JobPosting" in t)): continue
            loc = n.get("jobLocation"); loc = loc[0] if isinstance(loc, list) and loc else loc
            addr = (loc or {}).get("address", {}) if isinstance(loc, dict) else {}
            country = addr.get("addressCountry"); country = country.get("name") if isinstance(country, dict) else country
            locname = ", ".join(x for x in [addr.get("addressLocality"), addr.get("addressRegion"), country] if x) or None
            remote = (n.get("jobLocationType") or "").upper() == "TELECOMMUTE"
            sal = None; bs = n.get("baseSalary")
            if isinstance(bs, dict):
                v = bs.get("value", {}); 
                if isinstance(v, dict) and v.get("minValue") is not None: sal = f"{v.get('minValue')}-{v.get('maxValue')} {bs.get('currency','')} per {v.get('unitText','')}".strip()
            ident = n.get("identifier"); ident = ident.get("value") if isinstance(ident, dict) else ident
            url = n.get("url") or page_url
            out.append(RawJob(external_id=str(ident or url), title=(n.get("title") or "").strip(), location=locname, description=html_to_text(n.get("description")), job_url=url,
                apply_url=n.get("directApply") and url or url, posted_at=parse_dt(n.get("datePosted")), employment_type=str(n.get("employmentType") or "") or None, remote=remote or None,
                country=(country if country and len(str(country)) > 2 else guess_country(locname, country if country and len(str(country)) == 2 else None)), salary_text=sal,
                extra={"hiringOrganization": (n.get("hiringOrganization") or {}).get("name") if isinstance(n.get("hiringOrganization"), dict) else n.get("hiringOrganization")}))
    return [j for j in out if j.title]

def robots_allows(url: str, allow_local=False) -> bool:
    u = urlparse(url); rp = urllib.robotparser.RobotFileParser()
    try:
        r = httpx.get(f"{u.scheme}://{u.netloc}/robots.txt", headers={"User-Agent": UA}, timeout=15)
        if r.status_code >= 400: return True            # no robots file: no restriction published
        rp.parse(r.text.splitlines())
    except Exception: return False                        # cannot verify -> do not crawl
    return rp.can_fetch(UA, url)

def fetch_jobposting(url: str, allow_local=False) -> list[RawJob]:
    security.check_url(url, allow_local=allow_local)
    if not robots_allows(url, allow_local): raise PermissionError("robots.txt disallows (or could not be verified); not fetching. Use manual import.")
    r = httpx.get(url, headers={"User-Agent": UA}, timeout=30, follow_redirects=False)
    if r.is_redirect: raise security.UnsafeURL("redirect not followed; resubmit the final URL")   # redirects could point at internal hosts
    r.raise_for_status(); return parse_jobposting(r.text, url)
