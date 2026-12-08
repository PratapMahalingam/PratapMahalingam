"""Registry seeding: a company is only kept if its public board actually answered with jobs."""
from __future__ import annotations
from . import services as S
# Candidate board tokens to PROBE. Presence here is not a claim that they exist or hire; only a successful scan registers them.
CANDIDATES = {
 "greenhouse": ["stripe","airbnb","databricks","cloudflare","coinbase","figma","discord","duolingo","robinhood","datadog","mongodb","twilio","asana","instacart","reddit","gitlab","elastic","samsara","anthropic","lyft","pinterest","brex","checkr","mixpanel","okta","sofi","wise","monzo","revolut","deliveroo","gusto","toast","wayfair","squarespace"],
 "lever": ["palantir","spotify","plaid","mistral","kraken","outreach","weride","gopuff","paytm","cred","zoox","netlify","highspot","sennder","octopusenergy"],
 "ashby": ["ramp","notion","linear","openai","deel","cohere","perplexity","vercel","retool","mercury","modal","supabase","replit","clickhouse","zapier","benchling","1password","cursor"],
}
def probe_and_register(s, fetch=S.http_fetch, candidates=CANDIDATES, log=print):
    out = {"registered": [], "failed": []}
    for ats, boards in candidates.items():
        for b in boards:
            c = S.add_company(s, b.title(), ats, b, method="probe-seed")
            r = S.scan_company(s, c, fetch=fetch)
            if r["ok"] and r["jobs"] > 0:
                out["registered"].append((ats, b, r["jobs"])); log(f"ok   {ats}:{b} {r['jobs']} jobs")
            else:
                out["failed"].append((ats, b, r.get("error", "0 jobs"))); log(f"skip {ats}:{b} {r.get('error','0 jobs')}")
                s.delete(c)
            s.commit()
    return out
