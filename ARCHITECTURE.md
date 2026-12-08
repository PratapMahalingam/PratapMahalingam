# Architecture (as built)
```
adapters/ (greenhouse, lever, ashby: public JSON APIs) -> services.scan_company -> jobs (canonical key + fingerprint + content hash)
   -> visa.classify (rules, verbatim evidence) -> matching.evaluate (hard gates, then score) -> applications
   -> policy.authorize_submission -> browser_agent (Playwright state machine, checkpoints) -> receipts
interfaces (thin): api.py (FastAPI) | cli.py (Typer) | mcp_server.py (MCP) | web/ (Next.js)
```
* DB: SQLAlchemy 2 models, SQLite default, PostgreSQL-compatible. `create_all` is used; **no Alembic migrations yet**. pgvector is **not used yet**; semantic scoring is a local bag-of-words cosine (pluggable later).
* Duplicates: `jobs.canonical_key = ats:board:external_id`; `fingerprint = sha1(company|title|country)` is the cross-source dedupe key and the application dedupe key.
* Scaling design (not built): queue-based scan workers, per-host rate limits, ETag/hash incremental crawl, adaptive intervals (columns exist on `companies`).
