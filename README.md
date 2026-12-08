# Elsewhere AI

An independent, clean-room job discovery and application agent. It does not use Tsenta's backend, APIs, code, branding or credits.
**Status: early but real. Read [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) before relying on anything.**

## Quick start (tested path: SQLite, no Docker)
```bash
uv venv .venv && . .venv/bin/activate
uv pip install -e backend            # Python >=3.11
cp .env.example .env                 # never commit .env
export DATABASE_URL=sqlite:///data/elsewhere.db
elsewhere init
elsewhere seed-registry              # probes public Greenhouse/Lever/Ashby boards; keeps only those that answer (~2 min)
elsewhere match && elsewhere stats
elsewhere jobs                       # eligible matches with verbatim visa evidence
elsewhere serve                      # API on :8000
(cd web && npm install && npm run dev)   # dashboard on :3000
elsewhere mcp                        # MCP server over stdio
```
Tests: `cd backend && ELSEWHERE_CHROMIUM_PATH=/path/to/chromium python -m pytest` (the browser tests need Chromium; Playwright's own download also works).

## Safety model (enforced in code, covered by tests)
* Default mode is review; a submission needs explicit per-application approval. Autonomous mode is off unless enabled with caps/scope.
* One function, `policy.authorize_submission`, gates every path (browser agent, API, CLI, MCP, scheduler).
* `submitted` is only recorded with confirmation text; otherwise `submission_uncertain`, which is never auto-retried.
* Sensitive/legal answers are never guessed; CAPTCHA/OTP stops the run; page text is data, never instructions; SSRF guard on URLs.
* Never run the browser agent against a real employer's submit button without your explicit authorisation.
