# Implementation status (2026-12-09)

Authoritative sources: TEST_RESULTS.md (evidence), ROADMAP.md (milestones), DEFINITION_OF_DONE.md (criteria), PARITY_MATRIX.md (Tsenta comparison). `FEATURE_PARITY.md` is superseded by PARITY_MATRIX.md.

## Verified by running (106 tests)

Visa classifier, five ATS discovery adapters, hard-gated matching with review tiers, policy and audit chain, CV parsing and evidence-bound tailoring, screening answers, auth/sessions/tokens/vault, scheduler, recruiter inbox, assistant, URL import, MV3 extension in headless Chromium, Next.js UI end to end, PWA manifest and service worker registration.

## Built but only proven on synthetic input

CV pipeline (synthetic CV), browser agent (local form), inbox (synthetic emails).

## Not done

Real CV; 7 further ATS adapters; real-employer form testing; live AI calls; Gmail/Outlook/WhatsApp/iMessage; TLS; Postgres/Docker verification; pgvector (matching is rule-based plus lexical scoring, no embeddings); Alembic (additive `add_missing_columns` migration only); Tailwind (plain CSS).

## Known weaknesses

- 0 of 14.3k stored jobs currently pass all gates (corpus breadth + strict gates). See TEST_RESULTS.md.
- Visa rules are English-only regex; sponsorship wording is often employer boilerplate and may not be role-specific.
- 3.2k jobs have unknown country; URL import does not yet infer country from the location text.
- Seniority/experience gates are heuristics on titles and "N years" phrases.
