> **Superseded by PARITY_MATRIX.md** (built from Tsenta's public docs). Kept only for history.

# Feature parity
**Caveat:** Tsenta's public pages (help.tsenta.com, tsenta.com/*) were **not fetched or reviewed** in this session, so this table tracks the requirements in the project brief, not a verified Tsenta feature list. A review of the public docs is a TODO (see HANDOFF.md).
| Capability (from brief) | State |
|---|---|
| Career-page discovery (Greenhouse/Lever/Ashby) | Working (live-tested scan) |
| Visa/relocation classifier with verbatim evidence | Working (rules; 14 unit tests; known weaknesses in IMPLEMENTATION_STATUS) |
| Hard-gated matching + explanations | Working (no embeddings/pgvector, no salary/language/employer-reliability signals) |
| Review-mode apply with approval; autonomous gates, caps, emergency stop | Policy working and tested; no scheduler wired |
| Browser agent, state machine, checkpoints, confirmation detection, receipts | Working on synthetic form only |
| Duplicate prevention | Working (company+title+country fingerprint) |
| Dashboard | Partial: Overview, Match Feed, Company Explorer, tracker board (read-only) |
| MCP server / CLI | Partial (core tools) |
| Résumé/cover-letter tailoring, answer bank, CV import | **Missing** |
| 29 other ATS adapters, account creation/login, Workday etc. | **Missing** |
| Job-board URL import, extension, email/calendar, WhatsApp, PWA, cost dashboard, AI provider abstraction, assistant | **Missing** |
| Auth/RBAC, credential vault, export/delete | **Missing** |
