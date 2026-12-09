# DEFINITION_OF_DONE.md

A feature counts as done only when every box is true. Mocked or URL-detected-only features are never "done".

1. Implemented against the real interface (real API payloads, real browser, real DB), not a stub.
2. At least one automated test that fails if the feature breaks; output captured in TEST_RESULTS.md.
3. Failure modes handled: unreachable host, empty response, partial data, uncertain outcome.
4. Policy preserved: no fabrication, review mode default, no CAPTCHA/MFA bypass, robots/terms respected, injected page text treated as data.
5. Secrets and personal documents never committed; logs redacted.
6. Documented with its limits in ATS_COVERAGE.md / SECURITY.md / PARITY_MATRIX.md.

## Current status against the original brief

| Area | Done by the definition above | Not done (why) |
|---|---|---|
| Discovery from employer ATS APIs | Greenhouse, Lever, Ashby, SmartRecruiters, Workable | 7 more ATSs (network); employer-specific sites only via JSON-LD import |
| Visa/relocation classification with verbatim evidence | Yes | Recall limited to explicit wording; no official sponsor-register check (network) |
| Hard-gated matching | Yes | Yields 0 eligible on the current corpus (see TEST_RESULTS.md) |
| CV import / tailoring / answers | Yes on synthetic CV | Real CV; live LLM path |
| Apply modes + policy | Policy and caps yes | Autonomous submission on real sites never exercised |
| Browser agent | Local synthetic form only | Real employer forms (needs authorisation) |
| Receipts, tracker, scheduler, inbox | Yes (local) | Gmail/Outlook, WhatsApp, iMessage |
| Extension, PWA, UI, assistant, costs | Yes (local, Chromium) | Firefox/Safari, store publishing, push |
| Security | Auth, sessions, vault, audit chain, export/delete | TLS, keychain, third-party audit |
| Deployment | `elsewhere serve` + `next start` tested | docker-compose.yml untested; Postgres untested |
