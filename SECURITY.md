# Security
Implemented: SSRF guard (`security.check_url`), navigation restricted to the target host in the browser agent, prompt-injection markers flagged and logged (page text never drives behaviour), secrets redacted from receipts (sensitive field values), audit log, emergency stop, submission policy.
**Not implemented yet:** authentication/RBAC on the API (it binds to 127.0.0.1 and has **no auth**; do not expose it), encrypted credential vault / OS keychain, TLS termination, data export/deletion endpoints, retention config, browser worker container isolation, OAuth for email. Do not store employer-portal passwords until the vault exists.
Never commit `.env`, CVs, tokens or `data/` (gitignored). Tests use synthetic data only. Report issues privately to the repository owner.
