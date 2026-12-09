# SECURITY.md (updated 2026-12-09)

## Implemented and tested (test_security.py unless noted)

- Single-owner accounts; scrypt password hashes; 5-failure lockout; session idle expiry 12 h, absolute 7 d; sign-out-everywhere.
- Session and API tokens stored only as SHA-256 hashes. Scopes read/write/approve; extension/MCP tokens can never hold `approve`.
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
