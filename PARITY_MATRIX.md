# Parity matrix: Tsenta vs Elsewhere

**Method.** Tsenta column = what Tsenta's own public pages state, fetched 2026-12-08 (read-only research; no Tsenta account, API or MCP tool used). Statements are Tsenta's **claims**; I have not tested the product. "Not verified" marks things the brief asked about that the fetched pages do not state.
Sources read: help.tsenta.com `/supported-job-sites-and-ats`, `/how-tsenta-applies-to-jobs`, `/turn-on-auto-apply`, `/chrome-extension`, `/help/resume-tailoring-and-cover-letters`, `/help/work-authorization-and-visa-sponsorship`, `/help/track-job-applications`, `/help/connect-claude-chatgpt-mcp`, `/help/apply-by-imessage-and-whatsapp`, and tsenta.com `/ai-disclosure`.
Not read (linked but not fetched): application-records, connect-email-recruiter-replies, iphone-and-android-apps, pricing, getting-started, tsenta.com/auto-apply, /mcp, tsenta.com/international.
Elsewhere status legend: ✅ working + tested · 🟡 partial · ❌ missing. Updated: see git log.

## Facts about Tsenta that shape the design
* **No ATS vendor list is published** on the supported-sites page: it says the dashboard is the source of truth and users paste a job link to check. The 32-vendor list in the project brief is therefore **not verified** against Tsenta.
* Tsenta runs applications **in its cloud**, not in the user's tab; the extension only sends the job.
* Tsenta's "Aggressive" tailoring "may stretch claims". **Elsewhere deliberately has no such mode** (brief: never fabricate).
* Tsenta's visa support is US-centric (F-1/OPT, H-1B, etc. in its settings) and says it shows "sponsorship signals" but cannot promise sponsorship. Its filter keeps roles that say nothing about sponsorship; **Elsewhere's default is stricter** (needs evidence).

## Discovery & matching
| Capability | Tsenta (source) | Elsewhere |
|---|---|---|
| Career-page monitoring | Claims 300,000+ pages (how-tsenta-applies, ai-disclosure) | 🟡 53 verified boards on 3 ATSs; scaling design only |
| Match score vs résumé + preferences | Yes; tiers Excellent 75+/Strong 66+/Good 60+/Stretch 55+ (turn-on-auto-apply) | 🟡 hard gates + score; thresholds configurable; no tiers |
| Freshness | Auto Apply fixed to last 48h | 🟡 7-day default, configurable |
| Sponsorship labels on jobs: Sponsors visas / No sponsorship / Case by case | Yes (work-authorization) | ✅ richer classes with verbatim evidence (no "case by case" equivalent beyond `conflicting_statements`) |
| "Needs visa sponsorship" filter hiding no-sponsor/citizens-only/US-persons/clearance roles | Yes; roles silent on sponsorship still shown | ✅ stricter default; 🟡 clearance filter only via auth-required regex |
| "No clearance jobs" filter | Yes | ❌ dedicated filter |
| Relocation / accommodation / travel support detection | Not stated | 🟡 relocation + flights/accommodation phrases; weak coverage (task 6) |
| Worldwide-remote detection | Not stated | 🟡 strict rules, low yield |
| Paste a job link to check eligibility | Yes | 🟡 URL→ATS detection for 3 ATSs only |
| Job-board link resolution (LinkedIn/Indeed/Glassdoor/Wellfound/Dice/hiring.cafe) | Chrome ext. on those sites; skips Easy Apply | ❌ |

## Profile, résumé, answers
| Capability | Tsenta | Elsewhere |
|---|---|---|
| Multiple résumé profiles (create/duplicate/rename/import/delete, default) | Yes; PDF <10 MB, DOCX template import | 🟡 in progress (task 2) |
| Per-role tailoring with modes | Off / Honest / Aggressive | 🟡 in progress: Original / Conservative / Evidence-based (no stretching) |
| Diff view + approve/edit/use original | Yes | 🟡 in progress |
| Cover letters when form takes one | Yes | 🟡 in progress |
| Open-ended answers from profile | Yes | 🟡 in progress; legal/sensitive never guessed |
| Work authorisation per country (basis, visa type, sponsorship need) | Yes | 🟡 in progress |
| "What Tsenta remembers" saved preferences | Yes | ❌ |
| Résumé consistency per company for 1 year | Yes | ❌ |

## Applying
| Capability | Tsenta | Elsewhere |
|---|---|---|
| End-to-end submit on employer system incl. login/account creation/upload | Claimed, on supported systems | ❌ on real employers. ✅ synthetic form only |
| Review before submit (where system supports pausing) | Yes | ✅ policy-level approval gate; ✅ synthetic |
| Auto Apply: filters, min match, daily cap 1-150 (default 10), ≤60/run, 1-4 run times | Yes, Power plan | 🟡 policy + caps exist; no scheduler, no run times |
| Up to 5 searches each with own résumé | Yes | ❌ |
| Per-company 30-day limit; interview pause (default 60 d) | Yes | ❌ |
| Application password for sites needing accounts | Yes | ❌ (needs credential vault, task 7) |
| Failed attempts don't use allowance; holds on broken systems | Yes | n/a (no allowance); ❌ holds |
| Live overlay or headless with replay | Claimed (ai-disclosure) | ❌ (screenshots only) |
| Never submits LinkedIn Easy Apply | Yes | ✅ (not implemented at all) |

## Tracking & inbox
| Capability | Tsenta | Elsewhere |
|---|---|---|
| Tracker stages | Applied/Interviewing/Offer/Rejected/Ghosted; add manually; CSV import | 🟡 richer states in schema; read-only board; ❌ import/export |
| Inbox address + Gmail job sync, replies matched by job ID/thread/company/title; forward-only stage moves | Yes | ❌ |
| Application records (fields, answers, résumé, cover letter) | Yes | ✅ receipts for synthetic runs |
| Networking contacts (verified email only; never sends) | Yes | ❌ (out of scope unless requested) |

## Surfaces
| Capability | Tsenta | Elsewhere |
|---|---|---|
| Web dashboard | Yes | 🟡 4 read-only pages |
| iOS/Android apps | Yes | ❌ (PWA planned) |
| Chrome extension ("Apply now", opt-in "Apply when I open a job") | Yes | ❌ |
| iMessage / WhatsApp | Yes | ❌ (WhatsApp via authorised API planned) |
| MCP server / CLI | Yes, OAuth; Claude gets narrower tool set that can't approve/send | 🟡 stdio MCP (7 tools) + CLI; no OAuth; approval is never available via MCP ✅ |
| Pricing | Free 25 / $19 / $39 / $99 per month | n/a (self-hosted) |
