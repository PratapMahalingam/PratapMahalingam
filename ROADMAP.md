# ROADMAP.md

Status key: **Done** = implemented and covered by a passing test listed in TEST_RESULTS.md. **Partial** = works but with a stated gap. **Blocked** = needs a user decision, credential or network permission. **Not started**.

## Milestones (order from the project mandate)

| # | Milestone | Status | Evidence / gap |
|---|---|---|---|
| 1 | Tsenta research and parity matrix | Done | PARITY_MATRIX.md (from Tsenta's public help pages only; no private APIs) |
| 2 | CV import and profile | Done on synthetic CV | test_cv_tailor.py; the real CV has not been supplied |
| 3 | Tailoring, cover letter, screening answers | Done (deterministic); LLM path untested live | fabrication guard tested; no live AI call made |
| 4 | ATS expansion | Partial | Discovery adapters: Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Personio (live-verified, 3 allow-listed tenants). Workday, Oracle, SuccessFactors, iCIMS, BambooHR, Recruitee: **Blocked** (per-tenant hosts outside the network allowlist; detection only, which is NOT counted as support) |
| 5 | Browser fallback | Partial | State machine tested on a local synthetic form only. Multi-page/login/conditional fields and any real employer: **Blocked** pending network access and explicit approval |
| 6 | International discovery; zero-eligible investigation | Partial | Diagnosis done; corpus broadened; still 0 eligible (see TEST_RESULTS.md). More boards and official sponsor registers need host access |
| 7 | Auth, vault, sessions, audit before real submission | Done | test_security.py. Keychain, TLS and OAuth untested |
| 8 | Tracking, scheduling, inbox, extension, assistant, PWA, costs | Done locally | test_scheduler/inbox/assistant/extension/web_e2e. No Gmail/Outlook connector; no push notifications |
| 9 | Test on real employer sites without submitting | **Blocked** | Sandbox network allowlist excludes employer hosts; needs the user's decision |
| 10 | Push to GitHub, no secrets | Ongoing | branch `claude/elsewhere-ai-tsenta-alternative-cjjq6b` |

## Next, in order

1. Real CV from the user; confirm profile; set true work authorisation per country.
2. User decision on network access (see HANDOFF.md) to unblock steps 4, 5, 6 and 9.
3. Per-tenant adapters (Workday first; it is the largest source of enterprise graduate roles).
4. Real-employer dry runs (fill, screenshot, never submit) with explicit per-site approval.
5. Gmail/Outlook OAuth ingest; calendar; improved country inference; installable PWA push.

## Not planned (deliberate)

- Bypassing CAPTCHA, OTP/MFA or employer access controls.
- Scraping LinkedIn, Indeed, Glassdoor and similar boards (their pages are read only from the user's own browser via the extension).
- An "aggressive" tailoring mode that could invent claims.
- Using Tsenta's backend or private APIs.

## Next hardening items (from reasoner review, 2026-12-10)
- Normalise countries to ISO codes; treat missing job country as a hard fail in matching gates.
- Scope sponsorship evidence to the job's country (e.g. "H-1B in the US" must not confirm a UK role).
- Seniority gate: "Senior Associate"/"Associate Director" must not pass as entry; "not entry-level" must not match.
- Adapters: Personio DONE; add more tenants by exact host (sandbox allowlist is exact-host only). Recruitee (token deadline 10 Feb 2027 per docs; unverified), BambooHR (undocumented endpoint, owner decision needed). All per-tenant hosts remain blocked by the sandbox allowlist.

## Reference projects reviewed (2026-12-10; both MIT, ideas only, no code copied)
- career-ops-hq/career-ops: Claude-Code workflow; scoring, tailored CV PDFs, tracker, follow-ups, rejection-pattern analysis; never submits.
- ai-job-search-dev/ai-job-search: Claude-Code skills; scrape, rank, LaTeX CV/cover letter, tracker, Gmail sync, interview prep, upskill analysis.
- Already in Elsewhere: discovery, scoring gates, CV tailoring, tracker, reply classification, follow-ups, injection guard, browser agent that stops for approval.
- Added: `/insights` (funnel and response rate, stale postings, skill gaps from a fixed vocabulary; `insights.py`, web page, 4 tests).
- Interview prep packs DONE (`interview.py`, `GET /api/jobs/{id}/interview-prep`, `/interview?job=ID`, evidence-quoted, no LLM). Not yet built: offline HTML report export, Notion/Gmail sync (needs connector decisions), posting-liveness re-check beyond expiry.
