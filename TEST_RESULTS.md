# TEST_RESULTS.md

Captured output, not summaries. Re-run to reproduce.

## Reproduce

```bash
uv venv .venv --python 3.13 && uv pip install -e backend --python .venv/bin/python
cd web && npm ci && npx next build && cd ..          # only needed for the UI e2e test (it skips without web/.next)
cd backend
ELSEWHERE_CHROMIUM_PATH=/opt/pw-browsers/chromium python -m pytest -v -p no:warnings
```

`ELSEWHERE_CHROMIUM_PATH` points at a Chromium binary (the browser-agent, extension and UI e2e tests launch real headless Chromium; without it, those fail on a Playwright/browser version mismatch). Ports 3000 and 8000 must be free for the UI e2e test (it skips otherwise).

## Result of the last full run (2026-12-29, EVA)

**195 passed, 1 deselected** (`--deselect tests/test_web_e2e.py`, which needs free ports and a built web UI). 39 of these are EVA tests (`tests/test_eva.py`) plus `tests/test_eva_pii_guard.py`.

Live checks (not unit tests):
- the vault was restored from the artifact database into an empty `EVA_HOME`, keeping 568 history rows, 4 academic records, 3 open applications and 5 notification keys;
- a dry run on a live Greenhouse form filled 10 fields, uploaded the CV and set 2 custom dropdowns. It stopped at 6 owner-only questions, so the review stage was not reached and nothing was submitted.

## Earlier run (2026-12-09)

**156 passed, 0 failed, 0 skipped** (2026-12-10; 152 before interview prep; 149 before Insights; 145 before the Personio adapter; 133 before the visa hardening tests; 106 was the baseline before approval enforcement. Tests per commit: 23, 31, 31, 48, 66, 94, 104, 105, 106, 113, 113, 133; none removed or renamed. A "117" figure appears nowhere in git history or the docs and could not be reproduced), about 30 s.

| File | Tests | What is exercised |
|---|---|---|
| test_visa.py | 14 | Visa/relocation classifier on verbatim phrases, incl. regressions found on real postings |
| test_pipeline.py | 14 | Adapters on captured real API payloads, gates, dedupe, policy, audit chain, scan safety |
| test_adapters_more.py | 6 | SmartRecruiters paging/cutoff/partial listing, Workable |
| test_browser_agent.py | 6 | Playwright agent against a LOCAL synthetic form only |
| test_cv_tailor.py | 15 | CV parsing, fabrication guard, tailoring modes, screening answers |
| test_cv_interfaces.py | 2 | CV/tailor through API and CLI |
| test_security.py | 13 | Passwords, sessions, lockout, scopes, CSRF, vault, redaction, export/delete |
| test_scheduler.py | 7 | Durable runs, catch-up, stale recovery, no submission |
| test_inbox.py | 8 | Email classification/matching, uncertain-submission resolution |
| test_assistant.py | 9 | Intent routing over stored data, refusals |
| test_importer.py | 8 | JSON-LD, SSRF/robots guards, restricted boards never fetched |
| test_extension.py | 3 | MV3 manifest, ATS detection (node), extension loaded in headless Chromium against a live API |
| test_web_e2e.py | 1 | Real Next.js server + real API + Chromium: login, CV upload/confirm, tailoring, assistant, PWA SW registration, mobile overflow, auth redirect |

## What these tests do NOT prove

- No test touched a real employer's application form. The browser agent is verified only on `backend/tests/synthetic/apply.html`.
- No live AI provider call was made (Anthropic/OpenAI/Ollama paths are unexercised); tailoring tests use the deterministic path.
- OS keychain storage, Gmail/Outlook, WhatsApp/iMessage, Postgres, Docker Compose and TLS deployment are untested.
- The CV pipeline ran on a synthetic CV ("Alex Sample"), not the candidate's real CV.
- Captured fixtures are trimmed real responses from public ATS APIs on the capture date; they do not prove behaviour on today's live data.

## Live-discovery measurement (corpus, not a unit test)

`elsewhere match` / `elsewhere diagnose` on the local database after scanning 89 public boards (greenhouse 47, ashby 18, lever 14, smartrecruiters 9, workable 1):

- 14,323 jobs evaluated, **0 eligible**; tiers: ineligible 13,973, unconfirmed 333, verify_visa 9, relocation_only 8.
- Jobs blocked by exactly one gate: immigration 399, entry_signal 21, seniority 21, freshness 15.
- 3,194 stored jobs have no inferred country; this is a known weakness.

A second probe of a few hundred guessed board slugs (registry.CANDIDATES_INTL) registered only 8 additional boards, all SmartRecruiters (the earlier probe had already registered the Greenhouse, Lever and Ashby boards counted above). Most guessed slugs do not exist or are empty; board names are not claims.

## Full verbose pytest listing

```text
platform linux -- Python 3.13.18, pytest-9.2.0, pluggy-1.7.0 -- /home/user/PratapMahalingam/.venv/bin/python
rootdir: /home/user/PratapMahalingam/backend
collecting ... collected 106 items
tests/test_adapters_more.py::test_smartrecruiters_parse_real_fixture PASSED [  0%]
tests/test_adapters_more.py::test_workable_parse_real_fixture PASSED     [  1%]
tests/test_adapters_more.py::test_detect PASSED                          [  2%]
tests/test_adapters_more.py::test_smartrecruiters_incremental_and_no_false_expiry PASSED [  3%]
tests/test_adapters_more.py::test_experience_level_gates PASSED          [  4%]
tests/test_adapters_more.py::test_additive_migration PASSED              [  5%]
tests/test_assistant.py::test_search_returns_only_stored_rows_with_evidence PASSED [  6%]
tests/test_assistant.py::test_dubai_relocation_and_accommodation PASSED  [  7%]
tests/test_assistant.py::test_unusual_industries PASSED                  [  8%]
tests/test_assistant.py::test_empty_result_is_reported_not_invented PASSED [  9%]
tests/test_assistant.py::test_prepare_shortlists_only_and_never_submits PASSED [ 10%]
tests/test_assistant.py::test_prepare_with_nothing_eligible PASSED       [ 11%]
tests/test_assistant.py::test_submitted_this_week_reports_truthfully PASSED [ 12%]
tests/test_assistant.py::test_pause_and_no_reenable PASSED               [ 13%]
tests/test_assistant.py::test_assistant_endpoint_and_unknown PASSED      [ 14%]
tests/test_browser_agent.py::test_completes_synthetic_form_with_confirmation PASSED [ 15%]
tests/test_browser_agent.py::test_not_submitted_without_user_approval PASSED [ 16%]
tests/test_browser_agent.py::test_sensitive_answers_never_guessed PASSED [ 16%]
tests/test_browser_agent.py::test_missing_confirmation_is_uncertain_not_submitted PASSED [ 17%]
tests/test_browser_agent.py::test_emergency_stop_blocks_agent PASSED     [ 18%]
tests/test_browser_agent.py::test_ssrf_guard PASSED                      [ 19%]
tests/test_cv_interfaces.py::test_api_cv_flow PASSED                     [ 20%]
tests/test_cv_interfaces.py::test_cli_import PASSED                      [ 21%]
tests/test_cv_tailor.py::test_parse_txt PASSED                           [ 22%]
tests/test_cv_tailor.py::test_extract_docx_and_pdf PASSED                [ 23%]
tests/test_cv_tailor.py::test_unsupported_format PASSED                  [ 24%]
tests/test_cv_tailor.py::test_tailoring_blocked_until_confirmed PASSED   [ 25%]
tests/test_cv_tailor.py::test_conservative_never_adds_facts_and_reorders PASSED [ 26%]
tests/test_cv_tailor.py::test_original_mode_is_verbatim PASSED           [ 27%]
tests/test_cv_tailor.py::test_fabrication_guard PASSED                   [ 28%]
tests/test_cv_tailor.py::test_evidence_based_accepts_faithful_and_rejects_fabricated_rewrites PASSED [ 29%]
tests/test_cv_tailor.py::test_evidence_based_without_provider_equals_conservative PASSED [ 30%]
tests/test_cv_tailor.py::test_prompt_injection_in_job_text_does_not_enter_documents PASSED [ 31%]
tests/test_cv_tailor.py::test_cover_letter_is_evidence_bound PASSED      [ 32%]
tests/test_cv_tailor.py::test_documents_stored_permanently PASSED        [ 33%]
tests/test_cv_tailor.py::test_docx_render_is_plain PASSED                [ 33%]
tests/test_cv_tailor.py::test_screening_answers PASSED                   [ 34%]
tests/test_cv_tailor.py::test_authorised_country_feeds_matching PASSED   [ 35%]
tests/test_extension.py::test_manifest_minimal_permissions PASSED        [ 36%]
tests/test_extension.py::test_detect_js_with_node PASSED                 [ 37%]
tests/test_extension.py::test_extension_loads_and_checks_a_vacancy PASSED [ 38%]
tests/test_importer.py::test_parse_jobposting_jsonld PASSED              [ 39%]
tests/test_importer.py::test_fetch_respects_ssrf_and_robots PASSED       [ 40%]
tests/test_importer.py::test_import_custom_page_end_to_end PASSED        [ 41%]
tests/test_importer.py::test_restricted_board_never_fetched_only_user_page_data PASSED [ 42%]
tests/test_importer.py::test_import_supported_ats_url_scans_board PASSED [ 43%]
tests/test_importer.py::test_duplicate_across_sources PASSED             [ 44%]
tests/test_importer.py::test_import_api_needs_auth PASSED                [ 45%]
tests/test_importer.py::test_page_supplied_location_infers_country PASSED [ 46%]
tests/test_inbox.py::test_classification PASSED                          [ 47%]
tests/test_inbox.py::test_company_match_moves_stage_and_drafts PASSED    [ 48%]
tests/test_inbox.py::test_idempotent_and_thread_matching PASSED          [ 49%]
tests/test_inbox.py::test_vacancy_id_matching_and_two_apps_same_company PASSED [ 50%]
tests/test_inbox.py::test_stages_only_move_forward PASSED                [ 50%]
tests/test_inbox.py::test_confirmation_email_resolves_uncertain_with_receipt PASSED [ 51%]
tests/test_inbox.py::test_unrelated_mail_changes_nothing PASSED          [ 52%]
tests/test_inbox.py::test_follow_up_due PASSED                           [ 53%]
tests/test_pipeline.py::test_adapter_parsing_real_fixtures PASSED        [ 54%]
tests/test_pipeline.py::test_detect_ats PASSED                           [ 55%]
tests/test_pipeline.py::test_scan_idempotent_and_expiry PASSED           [ 56%]
tests/test_pipeline.py::test_scan_failure_does_not_verify PASSED         [ 57%]
tests/test_pipeline.py::test_gates PASSED                                [ 58%]
tests/test_pipeline.py::test_policy_requires_approval_and_dedupes PASSED [ 59%]
tests/test_pipeline.py::test_uncertain_never_retried_and_no_confirm_no_submit PASSED [ 60%]
tests/test_pipeline.py::test_emergency_stop_and_autonomous_scope PASSED  [ 61%]
tests/test_pipeline.py::test_autonomous_daily_cap PASSED                 [ 62%]
tests/test_pipeline.py::test_ineligible_job_cannot_be_submitted PASSED   [ 63%]
tests/test_pipeline.py::test_no_entry_signal_fails PASSED                [ 64%]
tests/test_pipeline.py::test_company_level_policy_and_tiers PASSED       [ 65%]
tests/test_pipeline.py::test_verify_tier_cannot_be_submitted PASSED      [ 66%]
tests/test_pipeline.py::test_empty_listing_does_not_expire_jobs PASSED   [ 66%]
tests/test_scheduler.py::test_slots_catch_up_same_day_only PASSED        [ 67%]
tests/test_scheduler.py::test_disabled_and_emergency_stop PASSED         [ 68%]
tests/test_scheduler.py::test_runs_each_slot_once_and_is_restart_safe PASSED [ 69%]
tests/test_scheduler.py::test_crashed_run_is_recovered_not_repeated PASSED [ 70%]
tests/test_scheduler.py::test_failure_is_recorded PASSED                 [ 71%]
tests/test_scheduler.py::test_run_prepares_but_never_submits PASSED      [ 72%]
tests/test_scheduler.py::test_per_company_limit_and_interview_pause PASSED [ 73%]
tests/test_security.py::test_password_hashing_and_policy PASSED          [ 74%]
tests/test_security.py::test_login_lockout_and_session_expiry PASSED     [ 75%]
tests/test_security.py::test_api_requires_auth_and_scopes PASSED         [ 76%]
tests/test_security.py::test_setup_only_once_and_token_creation_needs_session PASSED [ 77%]
tests/test_security.py::test_vault_encrypts_and_binds_to_host PASSED     [ 78%]
tests/test_security.py::test_vault_refuses_template_key PASSED           [ 79%]
tests/test_security.py::test_redaction_and_audit_chain PASSED            [ 80%]
tests/test_security.py::test_export_and_delete PASSED                    [ 81%]
tests/test_security.py::test_retention_keeps_submitted_docs PASSED       [ 82%]
tests/test_security.py::test_url_guard_still_blocks_private PASSED       [ 83%]
tests/test_security.py::test_ai_budget_and_metering PASSED               [ 83%]
tests/test_security.py::test_local_model_is_free_and_unpriced_ok PASSED  [ 84%]
tests/test_security.py::test_costs_endpoint_reports_honestly PASSED      [ 85%]
tests/test_visa.py::test_explicit_sponsorship PASSED                     [ 86%]
tests/test_visa.py::test_negations_win PASSED                            [ 87%]
tests/test_visa.py::test_relocation_does_not_imply_visa PASSED           [ 88%]
tests/test_visa.py::test_visa_and_relocation_both PASSED                 [ 89%]
tests/test_visa.py::test_right_to_work_required PASSED                   [ 90%]
tests/test_visa.py::test_company_level_only_is_unconfirmed PASSED        [ 91%]
tests/test_visa.py::test_advertised_internationally_is_not_eligibility PASSED [ 92%]
tests/test_visa.py::test_screening_question_is_not_evidence PASSED       [ 93%]
tests/test_visa.py::test_conflict PASSED                                 [ 94%]
tests/test_visa.py::test_work_permit_assistance PASSED                   [ 95%]
tests/test_visa.py::test_intl_remote PASSED                              [ 96%]
tests/test_visa.py::test_relocation_negative PASSED                      [ 97%]
tests/test_visa.py::test_willing_to_relocate_not_evidence PASSED         [ 98%]
tests/test_visa.py::test_marketing_text_is_not_intl_remote PASSED        [ 99%]
tests/test_web_e2e.py::test_full_ui_flow PASSED                          [100%]
============================= 106 passed in 29.44s =============================
```


## RuFlo benchmark (n=1, indicative only)
Task: recall 4 project facts. RuFlo memory agent: 26,504 tokens, 10 tool calls, 11.0 s, 4/4 current. Control (read repo files, no memory): 103,073 tokens, 4 calls, 11.4 s, partly stale (docs were stale). One run with different agents is not a valid saving claim. The tool-schema reduction (about 79k to 3.7k tokens) is reported separately and is not claimed as a saving.

## Visa/matching hardening (2026-12-10, found by the elsewhere-reasoner agent, fixed by elsewhere-executor, re-verified by the lead)
Reviewer risks were inferred from reading code; 6 of 12 new tests in `tests/test_visa_hardening.py` failed before the fix, which confirmed them. Fixed (all stricter): sponsorship plus a right-to-work requirement is now CONFLICT, not SPONSORSHIP_CONFIRMED; "not available/possible/currently sponsoring/without sponsoring" are negative; "immigration services" no longer counts as sponsorship; "International ..." titles are no longer excluded as internships. Open (not fixed): country normalisation / missing-country gate bypass, evidence not scoped to the job's country, "Senior Associate" seniority bypass, "not entry-level" and "in business for 25 years" description heuristics.
