#!/usr/bin/env python3
"""Seed RuFlo project memory (namespace elsewhere-ai) with NON-SENSITIVE project facts. Deterministic; no LLM.
Never put CV text, passwords, vault keys, email contents or candidate details here: entries are screened by this allow-pattern."""
import os, re, subprocess, sys
NS = "elsewhere-ai"
FACTS = {
 "decision-approval-backend": ("policy", "Submission approval is enforced in the backend (approvals.py): bound to a sha256 of employer, vacancy, posting content, form URL, resume hash and answers; owner password re-entry in an interactive session or TTY; expires in 24h; single use. API tokens can never approve. record_outcome('submitted') needs a consumed approval."),
 "decision-no-autonomous-bypass": ("policy", "Autonomous/scheduler actors no longer bypass approval: every actor needs a matching unused approval. Scheduler only prepares applications."),
 "arch-stack": ("arch", "Backend Python 3.13 FastAPI + SQLAlchemy 2 (SQLite default, DATABASE_URL), Typer CLI, MCP server, Playwright browser agent, Next.js 16 UI with /api proxy rewrites (BACKEND_URL read at build time), MV3 extension, PWA."),
 "arch-visa-classifier": ("arch", "visa.py is rule-based and returns verbatim evidence, source URL and confidence. Relocation never implies a visa. Screening-question text is not evidence."),
 "arch-matching-gates": ("arch", "matching.py runs hard gates first (India exclusion, freshness 7 days, immigration, seniority, early-career signal, years of experience) then scores. Tiers: eligible, verify_visa, relocation_only, unconfirmed, ineligible."),
 "arch-adapters": ("ats", "Discovery adapters: Greenhouse, Lever, Ashby, SmartRecruiters, Workable, tested on captured real responses. Workday, Oracle, SuccessFactors, iCIMS, BambooHR, Personio, Recruitee are not implemented; URL detection is not an adapter."),
 "arch-identity-dedupe": ("arch", "canonical_key = ats:board:external_id; fingerprint = sha1(company|title|country) is the cross-source dedupe and application dedupe key."),
 "arch-security": ("security", "scrypt passwords, hashed session/API tokens, lockout, CSRF header, central authenticate dependency, Fernet vault from ELSEWHERE_SECRET_KEY, hash-chained redacted audit log, SSRF guard, robots respected, restricted boards never fetched."),
 "status-milestones-done": ("status", "Done and tested (132 tests): discovery adapters, visa classifier, gated matching, CV import and tailoring on a synthetic CV, auth/vault/audit, scheduler, inbox, assistant, URL import, MV3 extension, Next.js UI, PWA, backend approval enforcement, RuFlo project integration."),
 "status-pending": ("status", "Pending: remaining ATS adapters (per-tenant hosts need network decision), PostgreSQL and Docker verification, real CV import by owner, real-employer dry run, Gmail/Outlook ingest, country inference for jobs with unknown country."),
 "status-finding-zero-eligible": ("status", "On 14.3k stored jobs from 89 boards, 0 pass every hard gate; 17 are in verify tiers. Cause is corpus breadth, not gate strictness."),
 "env-sandbox-network": ("env", "Sandbox allowlist: greenhouse, lever, ashby, smartrecruiters, workable APIs plus huggingface.co and us.aws.cdn.hf.co. Node fetch needs NODE_USE_ENV_PROXY=1. Employer hosts are blocked."),
 "env-tests": ("env", "Run: cd backend && ELSEWHERE_CHROMIUM_PATH=/opt/pw-browsers/chromium python -m pytest -p no:warnings -q. Ports 3000 and 8000 must be free for the web e2e test or it skips."),
 "rule-never-store": ("policy", "Never store CV contents, passwords, vault keys, email contents or candidate details in RuFlo memory. data/ is denied to agents."),
 "rule-git": ("policy", "Develop on claude/elsewhere-ai-tsenta-alternative-cjjq6b; commit and push there; no PR, force-push or merge to main without authorisation. Commits end with Co-Authored-By and Claude-Session trailers."),
 "history-test-counts": ("status", "Test counts by commit: 23, 31, 31, 48, 66, 94, 104, 105, 106, 113, 113, 132. No test was ever removed or renamed. A reported 117 is not reproducible from any commit."),
}
BAD = re.compile(r"(password\s*[:=]|api[_-]?key|secret\s*[:=]|BEGIN [A-Z ]*KEY|@[a-z0-9-]+\.(com|net|org)|linkedin\.com/in/)", re.I)
env = {**os.environ, "RUFLO_FUNNEL": "0", "NODE_USE_ENV_PROXY": "1"}
for k, (tag, v) in FACTS.items():
    if BAD.search(v): sys.exit(f"refusing to store {k}: looks sensitive")
    r = subprocess.run(["npx", "ruflo", "memory", "store", "-n", NS, "-k", k, "--scan-content", "--tags", tag, "--value", v], capture_output=True, text=True, env=env)
    print(("ok  " if r.returncode == 0 and "OK" in r.stdout else "FAIL"), k)
