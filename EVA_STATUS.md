# EVA status and checkpoint

EVA (Executive Virtual Assistant) is a career assistant built on top of Elsewhere (`backend/eva/`). This file is the resume point for any session. It holds no candidate data. Private data lives in `EVA_HOME` (`~/.eva`, outside the repo) and in the owner-only Command Centre database. `tests/test_eva_pii_guard.py` enforces this.

## Architecture (decisions)
- **Engine:** the existing Elsewhere backend (FastAPI, SQLAlchemy/SQLite, Playwright, hash-chained audit, approvals, mandates). EVA adds orchestration, not replacements.
- **Modules:**
  - `kb` (evidence-linked knowledge base; verified, cv_stated and missing kept separate)
  - `history` (import and dedupe of past applications)
  - `scoring` (hard gates first, explainable scores, six classes)
  - `forge` (tailored CV and cover letter in PDF and DOCX, with an extraction check)
  - `apply` (answer plan, dry run, submit)
  - `scholar` (funded academic programmes)
  - `notify` (deduped, capped push outbox; Telegram and SMTP adapters)
  - `persona` (natural-language intents)
  - `cycle` (daily pipeline)
  - `sync` / `bundle` (state to and from the Command Centre database)
- **Runner:** a daily Claude Code scheduled task in a fresh cloud session. Each run restores state from the artifact database `vault/*`, runs `eva cycle`, dumps state back, refreshes `board/*` and `meta/state`, and sends push notifications. Claude Code is not an always-on service. This is a scheduled job, and nothing runs between runs.
- **Command Centre:** owner-only artifact page (`backend/eva/web/index.html`).
  - Shows ranked opportunities, applications, activity and alerts.
  - Chat answers only from stored data.
  - Voice: in-page text-to-speech and dictation.
  - Emergency stop writes `commands/stop`.
  - The page cannot grant a mandate. That grant was refused by the auto-mode safety check.
- **Submission:** the daily cycle never submits. A real submission is `eva submit <id>`, which requires one of:
  - a per-item approval (password on a TTY), or
  - an owner-signed mandate (`eva mandate-grant`, TTY, at most 30 days, caps, confirmed visa support, owner-excluded countries).

  Academic submissions, legal declarations, referees and open-ended questions always pause for the owner.

## Checklist (state at 2026-12-29)
| Area | State |
|---|---|
| Knowledge base, dedupe against past applications | verified on real data |
| Discovery: 104 verified public ATS boards | verified |
| Eligibility gates (country exclusion, sponsorship, engineering-degree guard, English) | verified |
| CV and cover letter (PDF + DOCX, text extraction check) | verified |
| Answer plan (sponsorship, relocation, address → owner) | verified on a live form |
| Live-form dry run on Greenhouse | 10 fields filled, CV uploaded, 2 custom dropdowns set; stopped at 6 owner-only questions, so the review stage was not reached; nothing sent |
| Real submission | not usable now: it needs a per-item approval or a mandate, both granted with the owner password on a TTY. Scheduled containers have no TTY and do not carry mandates. reCAPTCHA hosts are refused by the network, so a submit page with a CAPTCHA stops as `blocked_challenge` |
| Academic discovery | partial: EURAXESS scrape denied, other sources work |
| Email monitoring (IMAP) | awaiting credentials |
| Telegram / SMTP notifications | awaiting credentials; Claude app push used instead |
| Daily scheduled run | created; not verified until its first run |
| Command Centre data sync, vault restore into an empty `EVA_HOME` (incl. academic records and open applications) | verified |
| Prepared CV/letter files | live only in the run's container; the daily run sends them to the owner with SendUserFile |
| Not built | interview calendar, geographic map, recruiter inbox view, CV library view, salary intelligence; IMAP inbox is code awaiting credentials |

## Credentials needed (owner)
- IMAP app password, for inbox monitoring.
- Telegram bot token and chat id, or SMTP, only if channels other than Claude app push are wanted.
- `eva mandate-grant` run by the owner on a TTY, only if autonomous submission is wanted.

## Deploy / run
```
uv venv .venv --python 3.13 && uv pip install -e backend pytest --python .venv/bin/python
cd backend
../.venv/bin/eva restore <vault export>   # or a bundle dir
../.venv/bin/eva cycle --prepare 3
../.venv/bin/eva dry-run <application id> # fills the official form, never submits
../.venv/bin/eva dump <dir>               # write back to vault/*
```

## Known limitations
- A CAPTCHA (e.g. reCAPTCHA on Greenhouse submit) stops the run as `blocked_challenge`. EVA never bypasses one.
- Open-ended questions need the owner's own text, since no AI provider is configured for drafting answers.
- The scheduled task's fresh sessions need this repository and the artifact database tools available.

## Tests
`cd backend && ELSEWHERE_CHROMIUM_PATH=/opt/pw-browsers/chromium python -m pytest -p no:warnings -q`

Result: 195 passed, 1 deselected (the web e2e test needs free ports).
