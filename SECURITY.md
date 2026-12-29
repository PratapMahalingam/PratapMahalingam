# SECURITY.md (updated 2026-12-09)

## Implemented and tested (test_security.py unless noted)

- Single-owner accounts; scrypt password hashes; 5-failure lockout; session idle expiry 12 h, absolute 7 d; sign-out-everywhere.
- Session and API tokens stored only as SHA-256 hashes. Token scopes are read/write only; NO token (API, extension, MCP) can hold or exercise `approve`.
- Cookie sessions: HttpOnly, SameSite=Strict; cookie-authenticated writes need `X-Requested-With: elsewhere` and an allowed Origin (CSRF). Every `/api` route except health/login/setup goes through one `authenticate` dependency.
- Credential vault (Fernet), key from `ELSEWHERE_SECRET_KEY`; refuses the template value; secrets never returned by the API or written to logs.
- Hash-chained, redacted audit log with `elsewhere user verify-audit`.
- Submission policy in one function (`policy.authorize_submission`): emergency stop, duplicates, eligibility, explicit approval, autonomous caps, per-company limits, interview pause. Autonomous mode needs explicit activation; review mode is default.
- SSRF guard on every fetch (private/loopback/link-local/metadata blocked), no redirects followed on imports, robots.txt honoured, restricted boards (LinkedIn, Indeed, Glassdoor…) never fetched.
- Page and job text is untrusted: injection markers are flagged and never steer behaviour; sensitive/legal questions escalate to the user; CAPTCHA/OTP/MFA stop the run.
- Export and delete-all-data endpoints with retention helpers (`datarights.py`).
- Extension: manifest permissions are only `activeTab`, `scripting`, `storage` plus loopback hosts (checked in test_extension.py); it has no submit control.
- Service worker caches only static icons/manifest, never API data (e2e test registers it; the no-cache policy is by construction, not separately asserted).

## Not implemented / untested

- TLS and reverse-proxy hardening: the API binds to localhost and `secure` cookies are off. Do not expose it publicly as-is.
- OS keychain path (`ELSEWHERE_USE_KEYCHAIN`) is untested. The vault is only as strong as how `ELSEWHERE_SECRET_KEY` is stored.
- Browser-worker container isolation, rate limiting on the API, OAuth for email, multi-user RBAC, independent security audit.
- AI providers: `ai.py` has Anthropic/OpenAI/Ollama paths but none has been called. Candidate data goes only to the provider you configure; default is none.

Never commit `.env`, CVs, tokens, `data/`. Tests use synthetic data. Report issues privately to the repository owner.


## Submission approval (backend-enforced, `approvals.py`)
- An approval binds to one application: employer, company, vacancy, canonical key, posting content hash, job and form URLs, résumé sha256 and every answer, via a sha256 payload hash. Any change invalidates it.
- Creating one requires the owner's password (re-auth, shared lockout) from an interactive cookie session or a TTY; API tokens, agents, MCP and the scheduler are refused (403 / exit 2). Approvals expire after 24 h, are single-use (consumed at the final click) and revocable. Only answer keys and a hash are stored.
- `policy.authorize_submission` requires a matching approval for every actor, including autonomous ones; `record_outcome("submitted")` requires a consumed approval. Tests: `tests/test_approval_enforcement.py` (mutation check: disabling the approval check fails 13 tests).
- Residual risk: someone holding the owner's password and a live session can approve. The browser agent never bypasses CAPTCHA/MFA.

## RuFlo privilege review
- Advertised MCP tools are limited to 9 (`CLAUDE_FLOW_MCP_TOOLS` in `.mcp.json`): `memory_store/retrieve/search/list/stats`, `hooks_route/model-route/post-task/model-outcome`. Agent, swarm, workflow, session, task, embeddings, import/export/delete, worker, codemod tools are not advertised (guarded by `tests/test_ruflo_config.py`).
- Telemetry, federation, cloud agents, plugin marketplaces and the daemon are off. Launch fuse: `RUFLO_AI_MAX_CONCURRENT=1`, 2/hour, 8/day (RuFlo daemon launches only). RuFlo has no dollar cap; `maxAgents` is policy, not a runtime limit.
- Project permissions (`.claude/settings.json`): narrow allows (pytest, git add/commit, the single dev-branch push, installs); denies for force-push, push to main, other destructive git, `data/`, `.env*`, `.swarm`, raw sqlite, outbound POSTs; asks for Gmail, Tsenta apply/submit/reply, `elsewhere approve|authorize`, any other push.
- Rollback: `python scripts/rollback_ruflo.py` (verified in a clean copy: 124 RuFlo-independent tests pass without RuFlo; `--restore` reinstates).

## EVA additions (2026-12-29)
- `security.check_url`: an unresolvable host is still refused, with one exception. Exactly the official ATS form hosts in `PROXIED_FORM_HOSTS` (Greenhouse, Lever, Ashby) are allowed when an HTTPS egress proxy is configured, because there the proxy resolves DNS and the container cannot. Test: `test_proxied_form_host_fallback_is_narrow`.
- Browser label matching (`label_answer`) accepts only an exact label or the label rendered twice, never a prefix. A question that merely starts like an approved one is never answered. Test: `test_label_answer_is_exact_never_a_loose_prefix`.
- EVA private state (KB, CV text, application history, ledger, academic records) leaves `~/.eva` only to the owner-only Command Centre database (`vault/*`, owner read/write rules), never to the repository. `tests/test_eva_pii_guard.py` checks tracked and untracked files.
- The Command Centre page can only request an emergency stop. It cannot grant a mandate or approve a submission.
- Mandates are not part of the bundle. Each fresh scheduled container starts without one, so the daily run cannot submit.
