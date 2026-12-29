# HANDOFF.md (updated 2026-12-09)

Branch: `claude/elsewhere-ai-tsenta-alternative-cjjq6b` (no PR opened). Tests: 106 passing, see TEST_RESULTS.md.

## What I need from the owner (essential inputs; everything else proceeds without asking)

1. **The real CV** (PDF/DOCX/TXT). None exists in the repo or container. Import it: `elsewhere cv import <file>` (or the CV & Profile page), review the extraction, then `elsewhere cv confirm`. Until then tailoring refuses to run (by design).
2. **True work-authorisation facts per country** (CV & Profile page or `elsewhere cv work-auth`). Never guessed.
3. **Network decision.** The sandbox environment `elsewhere-ai-job-discovery` allows only boards-api.greenhouse.io, api.lever.co, api.ashbyhq.com, api.smartrecruiters.com, apply.workable.com. To go further, choose one: (a) unrestricted network for this environment; (b) add specific hosts (Workday/Oracle/iCIMS/BambooHR/Personio tenants are per-company hosts, so (a) is realistic for those; gov.uk for the UK sponsor register).
4. **Explicit authorisation, per employer, before any live submission or real-form dry run.** Nothing has ever been submitted to a real employer. CAPTCHAs/OTP/MFA are never bypassed; the agent stops and asks you.

## Run it

```bash
uv venv .venv --python 3.13 && uv pip install -e backend --python .venv/bin/python
export DATABASE_URL=sqlite:///data/elsewhere.db ELSEWHERE_SECRET_KEY=$(python -c "import secrets;print(secrets.token_urlsafe(32))")
elsewhere init && elsewhere user create <email>       # owner account
elsewhere seed-registry && elsewhere scan && elsewhere match && elsewhere diagnose
elsewhere serve                                        # API on 127.0.0.1:8000
cd web && npm ci && npm run build && npm start         # UI on :3000, proxies /api to 127.0.0.1:8000 (BACKEND_URL is read at BUILD time)
```

Extension: Chrome, load unpacked `extension/`, paste the backend URL and a token from `elsewhere user token <email> ext --kind extension`.

## State of the work

See ROADMAP.md (milestones), PARITY_MATRIX.md (vs Tsenta's public docs), DEFINITION_OF_DONE.md, ATS_COVERAGE.md, SECURITY.md, IMPLEMENTATION_STATUS.md.

Key finding: on 14.3k stored jobs from 89 boards, **0 pass every hard gate**; 17 are in human-verification tiers (verify_visa 9, relocation_only 8). Causes and counts are in TEST_RESULTS.md. The fix is corpus breadth (international/graduate-hiring employers, which need network access) not looser gates.

## Continuation order

1. Items 1 and 2 above, then rerun `elsewhere match` and use the Match Feed.
2. After the network decision: Workday adapter first (capture a real response as a fixture, then parser, then tests), then Oracle, SuccessFactors, iCIMS, BambooHR, Personio, Recruitee. A URL pattern is not an adapter.
3. Real-employer dry run (fill, screenshot, stop before submit) on one site you name.
4. Gmail/Outlook OAuth ingest (code path `inbox.ingest_rfc822` already exists and is tested).
5. Country inference for the ~3.2k jobs with unknown country; importer should infer country from location text.

## Gotchas

- Browser/extension/UI tests need `ELSEWHERE_CHROMIUM_PATH` and free ports 3000 and 8000.
- `data/`, `.env`, CVs and screenshots are gitignored. Never commit them.
- Tests must not create `robots.txt` etc. in the repo; fixtures clean up.

## RuFlo (workspace tooling, added 2026-12-09)

RuFlo 3.85.1 (`ruflo` npm wrapper over `@claude-flow/cli` 3.85.1) is installed project-locally (`package.json`, pinned) with config in `.claude/`, `.claude-flow/`, `.mcp.json` and `CLAUDE.md`. It does not touch Elsewhere's code or `data/`; `CLAUDE.md` puts the Elsewhere approval rules ahead of RuFlo's generated text. Guards: `backend/tests/test_ruflo_config.py`.

- Run RuFlo commands with `RUFLO_FUNNEL=0` (telemetry off; also set in settings and `.mcp.json`).
- Semantic search needs the MiniLM model from HuggingFace. In this sandbox that needs hosts `huggingface.co` and `us.aws.cdn.hf.co` allowed, and Node's fetch needs `NODE_USE_ENV_PROXY=1`. Without the model RuFlo silently falls back to hash vectors that are NOT semantic (it prints a warning). Model cache: `~/.cache/ruflo/models`.
- Do not run the web e2e test while another process holds port 3000 or 8000 (it skips, which reads as a pass in `-q` output; check for `s` in the dots).
- `@claude-flow/embeddings` is alpha-only on npm and was deliberately not installed.
- Not integrated: Gmail (no Gmail connector exists in this session), federation, Anthropic managed cloud agents, daemon auto-start, ruflo mods/marketplace plugins.

### RuFlo operating notes (2026-12-10)
- Memory has two stores (CLI `.swarm/memory.db`, MCP `.swarm/agentdb-memory.db`); CLI writes mirror to MCP, not the reverse. Write via CLI, read via MCP. Refresh with `python scripts/seed_ruflo_memory.py` (non-sensitive only). Semantic embeddings need the HuggingFace hosts and `NODE_USE_ENV_PROXY=1`, else a hash fallback is used.
- Only 9 MCP tools are advertised (see SECURITY.md); widen via `CLAUDE_FLOW_MCP_TOOLS` plus a test update.
- Approval model: see SECURITY.md. Suite baseline 145 (e2e fixture now kills the whole next-server process group).
- Rollback: `python scripts/rollback_ruflo.py [--dry-run|--restore DIR]`.
- Next: validate the 5 agents on genuine tasks (researcher: Recruitee/Personio/BambooHR docs; reasoner: visa/matching critique; verifier: evidence-substring test; email-manager: synthetic drafts; executor: adapter), then the ROADMAP.md items.

### Update 2026-12-10 (later)
- Personio adapter shipped (`adapters/personio.py`, board = subdomain, `name.com` for .jobs.personio.com); `http_fetch` now returns text for XML. Allowed tenant hosts: vivid.jobs.personio.de, nfon.jobs.personio.de, matrix42.jobs.personio.com. Each further tenant needs an exact-host allowlist addition (owner approval click).
- European country hints added to `guess_country`. Suite baseline now 149.
- Still open: Recruitee (token), BambooHR (undocumented), Workday/Oracle/SuccessFactors/iCIMS (host decisions), reasoner findings 3-5 (see ROADMAP).

- 2026-12-10: added Insights page/API (funnel, skill gaps). Baseline 152. Reference repos reviewed, see ROADMAP.md. Next: interview-prep and report export, remaining adapters after host approvals.
- 2026-12-10: interview prep packs shipped. Baseline 156.

## EVA (2026-12-29)
EVA career assistant lives in `backend/eva/`. Status, checklist, credentials and limitations: see EVA_STATUS.md.
