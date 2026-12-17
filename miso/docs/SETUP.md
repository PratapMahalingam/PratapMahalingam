# MISO setup, hosting and status

## 1. Run locally
`npm install && npm run dev`. Node 20+ is required. Open the app, wait a few seconds, and it refreshes discovery from the verified sources (also whenever data is more than 6 hours old and the app is opened).

## 2. Environment variables (all optional)
See `.env.example`. With none set you get: live discovery, matching, tracker, CV vault, FIFO calculator, free device voice, local storage.

| Variable | Effect |
|---|---|
| `MISO_ACCESS_TOKEN` | Server routes require header `x-miso-token`. Enter the same value in Profile → Server access. **Set this on any public deployment**; paid routes refuse to run in production without it. |
| `OPENAI_API_KEY`, `OPENAI_CHAT_MODEL` | Enables `/api/chat` for open-ended questions. **Paid.** |
| `OPENAI_LIVE_MODEL` | Model for GPT-Live voice (default `gpt-live-1.1`). **Paid.** |
| `OPENAI_TTS_MODEL` | Opt-in legacy speech model. OpenAI documents the Speech API models as shutting down 2027-01-06. |
| `ALT_TTS_URL` (+ key/model/voice) | Any OpenAI-compatible speech server, e.g. one you host yourself. |

Keys stay on the server. The browser only learns booleans from `/api/health`.

## 3. Free hosting
- **Vercel Hobby (simplest).** Import the repo, set the *Root Directory* to `miso`, add `MISO_ACCESS_TOKEN`. Discovery uses server routes, so a purely static host will not do discovery. Hobby limits may change; check Vercel's current terms before relying on them.
- **Cloudflare Pages / Netlify** also run Next.js; function time limits differ, so the batch size in `store.tsx` (6 sources per request) may need lowering.
- **Static-only hosting** works for the UI, tracker, vault and calculator, but live discovery will be unavailable.

Your data never leaves the device on any of these. Clearing browser storage deletes it, so use Profile → Backup regularly.

## 4. Install on iPhone
1. Open the deployed URL in **Safari** (not an in-app browser).
2. Share → **Add to Home Screen** → Add.
3. Open MISO from the Home Screen. Tap Miso once to unlock audio (iOS needs a tap before speech).
4. For better voices: Settings → Accessibility → Spoken Content → Voices → English → download an *Enhanced* voice (e.g. Moira or Karen if listed). MISO prefers them automatically. Which voices exist depends on your iOS version.

iOS can clear a web app's storage after weeks of non-use. Back up from Profile.

## 5. Verified vs pending

**Verified by automated checks in this build** (`npm run typecheck`, `lint`, `test`, `build`, `e2e`): TypeScript, lint, unit tests for parsing/matching/FIFO/backup/applications, production build, route rendering at seven widths with no horizontal overflow or console errors, navigation, tracker add/duplicate/move, no auto-applied on link open, backup download, wipe confirmation, theme persistence, PWA files served.

**Verified against live data (17 Dec 2026):** discovery via `/api/discover` against 43 public Greenhouse/Lever/Ashby/SmartRecruiters/Workable/Personio boards; tracked-list matching; EMLE, GLOCAL, M3EP and CERN facts read from their official pages.

**Not verified / not built:**
- **CVs were not available**, so skills are "from brief". Upload CVs in the vault to attach evidence.
- OpenAI chat and GPT-Live voice are written from the official docs but **untested without a key**.
- Real speech recognition and speech output depend on the browser; only the code paths, not audio, were exercised in the headless tests. Test on your iPhone.
- Workday, Oracle, SuccessFactors, university portals, Erasmus pages and IO sites have **no automated connector**.
- Scheduled background discovery doesn't exist; it refreshes when the app is opened.
- Supabase/Auth sync isn't wired. `db/schema.sql` is for later.
- 16 of your 25 tracked roles had no public feed to check; they're labelled as such.
- The private ChatGPT tracker page could not be read.
- WINTOUR is seeded as *Discovered* with a note, not *Applied*, because no evidence of submission was supplied.
- The Miso renderer is a 2.5D SVG, not real 3D.
- Whether your completed MBA affects eligibility for each Erasmus programme is **unverified**; check each programme's admission page.

## 6. Time-sensitive items (as of 17 Dec 2026)
- **CERN Junior Financial Analyst** closed 10 Dec 2026; it is kept as *Applied*. CERN requires nationality of a Member or Associate State, which India isn't, so it was likely ineligible anyway (confirm on the CERN page).
- **EMLE** (non-European applicants): 31 Dec 2026, 23:59 CET.
- **GLOCAL**: 14 Jan 2027, 13:00 UK. **M3EP**: 15 Jan 2027, 23:59 CET.
