# ATS coverage (updated 2026-12-09)

"Tested" means a passing automated test on a captured real response (trimmed, in `backend/tests/fixtures/`). URL detection alone is **not** counted as support.

| ATS | Discovery | Form autofill | Submission | Evidence / notes |
|---|---|---|---|---|
| Greenhouse | Tested (47 live boards scanned) | Not implemented for real sites | Not implemented | test_pipeline.py |
| Lever | Tested (14 boards) | same | same | test_pipeline.py |
| Ashby | Tested (18 boards) | same | same | test_pipeline.py |
| SmartRecruiters | Tested (9 boards; paginated, 14-day cutoff, detail only for new ids) | same | same | test_adapters_more.py |
| Workable | Tested (widget API; 1 board, 9 jobs) | same | same | test_adapters_more.py |
| Employer sites with JSON-LD JobPosting | Import by URL, tested on local pages | n/a | n/a | test_importer.py |
| Local synthetic form | n/a | Tested | Tested on the synthetic form only | test_browser_agent.py |
| **Personio** (public XML feed) | **Discovery implemented and live-verified 2026-12-10** on 3 tenants (vivid 18, nfon 7, matrix42 25 jobs); fixture is a trimmed live capture; `applyUrl` is in the feed | Not implemented | Not implemented | Per-tenant hosts must be allow-listed individually |
| Workday, Oracle Recruiting, SAP SuccessFactors, iCIMS, BambooHR, Recruitee | **Not implemented** (extension/URL detection only) | Not implemented | Not implemented | Blocked: per-tenant hosts outside the network allowlist |
| Rippling, JazzHR, Jobvite, Breezy, Paylocity, UKG, ADP, Dover, Gem, Zoho, BrassRing, CareerPlug, Dayforce, Hireology, Join, Phenom, Pinpoint, Polymer, Teamtailor, others | Not implemented | Not implemented | Not implemented | Not started |

No live submission to any real employer has been performed. Real-employer autofill is untested and needs the owner's explicit authorisation.
