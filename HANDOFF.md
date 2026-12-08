# Handoff: next steps in order
1. Fetch and read Tsenta public docs (help.tsenta.com, /auto-apply, /ai-disclosure, /mcp) with the web-fetch agent; rewrite FEATURE_PARITY.md from them. Do NOT call `mcp__Tsenta__*` tools.
2. CV import (PDF/DOCX via pypdf/python-docx) into `Candidate.evidence`; mark evidence verified; then tailoring with diff view and an answer bank (never guess legal answers).
3. Network: this env was switched to `elsewhere-ai-job-discovery` (allows greenhouse/lever/ashby APIs only). Add hosts via update_environment as needed.
4. Add Alembic, API auth + localhost-only binding check, credential vault, export/delete.
5. Scheduler (APScheduler) calling `policy.authorize_submission`; Redis/Celery queue; per-host rate limits.
6. More adapters (SmartRecruiters, Workable, Recruitee have public JSON APIs) each with a real-response fixture; then Workday.
7. Widen registry beyond tech; add non-India visa-friendly regions; tune classifier on a labelled sample.
8. Extension (MV3), job-board URL import (manual only), email OAuth, PWA, cost dashboard, AI provider abstraction.
Run: see README. Env: `DATABASE_URL=sqlite:///data/elsewhere.db`; browser tests need `ELSEWHERE_CHROMIUM_PATH`.
