# ATS coverage (honest; "tested" = backed by a passing automated test in this repo)
| ATS | Discovery | Autofill | Submission | Evidence |
|---|---|---|---|---|
| Greenhouse | **Tested** (parser vs. real captured response + live scan of 32 boards) | Not implemented | Not implemented | `tests/test_pipeline.py` |
| Lever | **Tested** (parser vs. real captured response + live scan of 8 boards) | Not implemented | Not implemented | same |
| Ashby | **Tested** (parser vs. real captured response + live scan of 13 boards) | Not implemented | Not implemented | same |
| Generic synthetic form (local) | n/a | **Tested** | **Tested on synthetic form only** | `tests/test_browser_agent.py` |
| Workday, Rippling, iCIMS, BambooHR, Workable, JazzHR, Jobvite, BreezyHR, Oracle, SmartRecruiters, Paylocity, UKG, ADP, Dover, Gem, Zoho, BrassRing, CareerPlug, Dayforce, Hireology, Join, Phenom, Pinpoint, Polymer, Recruitee, SuccessFactors, Teamtailor, Personio, custom | **Not implemented** | Not implemented | Not implemented | - |
No adapter is "fully supported". No live submission to any real employer has been performed or tested. Real-employer autofill/submission is untested.
