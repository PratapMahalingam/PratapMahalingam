# Implementation status (updated 2026-12-08)
## Verified by running
* 31 automated tests pass (visa classifier 14, pipeline/policy 11, browser agent 6 incl. real Chromium, SSRF). `cd backend && pytest`.
* Live scan: `seed-registry` probed 67 candidate board tokens; 53 answered with jobs and were registered (verified = successful scan). ~11.2k vacancies stored. The other 14 returned 404/0 jobs and were discarded.
* Live matching result for the user-stated candidate (no CV): **0 jobs pass every hard gate** in that snapshot (strict gates: confirmed visa support, early-career signal, <=7 days, not India). The registry is tech/startup-heavy; this is an honest outcome, not a bug. 22 jobs passed before the early-career gate was tightened and were visibly non-entry-level.
## Complete / partial / missing
See FEATURE_PARITY.md and ATS_COVERAGE.md. Biggest gaps: CV import and tailoring, answer bank, real-ATS autofill, scheduler, auth, vault, email, extension, board-URL import, pgvector, Alembic, Tailwind (UI uses plain CSS), Docker Compose untested.
## Known weaknesses
* Visa rules are English-only regex; sponsorship wording in only 710/11k postings is mostly one employer's boilerplate (Anthropic: "We do sponsor visas!"). Sponsorship-confirmed does not mean role-specific for every employer.
* Country is guessed from location strings for Greenhouse (null when unknown); unknown country does not trigger the India gate.
* Seniority/experience gates are heuristics on titles and "N years" phrases; "missing mandatory qualifications" is not extracted.
* Candidate evidence is only the two degrees stated in the brief (unverified). Scoring is therefore weak until a CV is imported.
