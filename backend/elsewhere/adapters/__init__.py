from .greenhouse import GreenhouseAdapter
from .lever import LeverAdapter
from .ashby import AshbyAdapter
from .smartrecruiters import SmartRecruitersAdapter
from .workable import WorkableAdapter
from .personio import PersonioAdapter
ADAPTERS = {a.ats: a() for a in (GreenhouseAdapter, LeverAdapter, AshbyAdapter, SmartRecruitersAdapter, WorkableAdapter, PersonioAdapter)}

# Every ATS named in the spec. Anything not in ADAPTERS is NOT implemented.
ALL_ATS = ["workday","greenhouse","lever","ashby","rippling","icims","bamboohr","workable","jazzhr","jobvite","breezyhr",
 "oracle_cloud","smartrecruiters","paylocity","ukg","adp","dover","gem","zoho_recruit","brassring","careerplug","dayforce",
 "hireology","join","phenom","pinpoint","polymer","recruitee","sap_successfactors","teamtailor","personio","custom"]

def detect_ats(url: str):
    for name, a in ADAPTERS.items():
        b = a.detect(url)
        if b: return name, b
    return None, None
