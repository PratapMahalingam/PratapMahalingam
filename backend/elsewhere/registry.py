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

# Second probe set: employers outside the US-tech core (EU / UK / Gulf / APAC / non-tech). Names are guesses to PROBE, not claims.
CANDIDATES_INTL = {
 "greenhouse": ["gocardless","starlingbank","checkout","truelayer","darktrace","snyk","bitpanda","n26","wolt","klarna","spotify","adyen","mollie","messagebird","elevenlabs","synthesia","improbable","cazoo","oxfordnanopore","arm","cloudflare","bolt","vinted","deepmind","isomorphic","tradeweb","tower-research-capital","janestreet","imc","optiver","citadel","point72","drw","virtu","hudsonrivertrading","aqr","man-group","wise","fanduel","draftkings","epicgames","riotgames","unity3d","roblox","scopely","niantic","blizzard","rovio","supercell","king","ea","ubisoft","paradoxinteractive"],
 "lever": ["binance","crypto","bitfinex","nexo","ledger","coinhako","matchesfashion","farfetch","swile","back-market","alan","qonto","contentsquare","dataiku","mirakl","payfit","getaround","ledgy","sumup","moonfare","cabify","glovo","typeform","travelperk","wefox","freenow","omio","sennder","comtravo","tide","paddle","thoughtmachine","cleo","curve","onfido","zopa","marshmallow","lendable","bulb","octopus"],
 "ashby": ["wise","monzo","cleo","ocado","oneinc","kraken","stripe","trade-republic","personio","pleo","lunar","vivid","moss","taxfix","forto","flix","tier","getir","revolut","anthropic","mistral","huggingface","ai21","stability","runway","synthflow","helsing","isomorphic","hippocratic","scale"],
 "smartrecruiters": ["BoschGroup","Ubisoft2","Sodexo","Experian","Equinox","LVMH","SmartRecruiters","Visa","Skechers","Deloitte","McDonaldsCorporation","Philips","Capgemini","Accor","Canon","Ericsson","Nokia","Henkel","Continental","Schaeffler","SAP","PwC","KPMG","EY","Wipro","TataConsultancyServices","Infosys","Adecco","Randstad","Hays","Michael-Page","Robert-Walters","Kuoni","Emirates","Etihad","DubaiHoldings","Majid-Al-Futtaim","Chalhoub-Group","Jumeirah","Marriott","Hilton","IHG","Accenture","McKinsey","BCG","Bain","Oliver-Wyman","Kearney","Roland-Berger","Zalando","Foodora","DeliveryHero","HelloFresh","Bertelsmann","Axel-Springer","Lufthansa","DHL","Maersk","MSC","Kuehne-Nagel","CMA-CGM","Vestas","Orsted","Shell","BP","TotalEnergies","Equinor","Siemens-Energy","Schlumberger","Halliburton","Baker-Hughes"],
 "workable": ["huggingface","workable","apply","careers","deliveroo","babbel","paddle","sumup","freeletics","gorillas","taxfix","scalablecapital","hellofresh","jobandtalent","bitpanda","mambu","solarisbank","moonfare","raisin","ottonova","penta","hometogo","wefox","tado","nuri"],
}
