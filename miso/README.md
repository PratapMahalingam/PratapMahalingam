# MISO — private career-intelligence companion

A mobile-first, local-first PWA built for one user. It discovers **real** postings from public ATS feeds, explains fit and eligibility, tracks applications, and talks through a kitten called **Miso**.

- No fake jobs, no sample listings. If a source can't be reached, the app says so.
- It never applies, emails or contacts anyone for you. Opening an apply link does not mark a role as applied.
- The fit score is a weighted explanation, **not a hiring probability**. Mandatory eligibility checks are separate and always win.
- Everything works with **zero paid services**. Paid options (OpenAI voice/chat) are off unless you add a key.

Setup, hosting, iPhone install and the verified-vs-pending list are in [`docs/SETUP.md`](docs/SETUP.md).

## Quick start

```bash
cd miso
npm install
cp .env.example .env.local   # optional; everything is optional
npm run dev                  # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint (zero warnings allowed) |
| `npm test` | Vitest unit tests |
| `npm run build` | Production build (copies the pdf.js worker first) |
| `npm run e2e` | Playwright checks against `BASE` (default `http://localhost:3111`) at 320/375/390/430/768/1024/1440 px |
| `npm run icons` | Regenerates app icons |
| `node scripts/verify-tracked.mjs` | Re-checks your tracked list against live feeds |

## Stack (as built)

Next.js 16 (App Router), React 19, TypeScript, Tailwind 4, Motion, Lucide, Recharts, IndexedDB (`idb`), `pdfjs-dist` + `mammoth` for CV parsing, `zod` for API validation, Vitest + Playwright.
Not used: shadcn/ui (the few primitives are hand-written in `src/components/ui.tsx`), Three.js (Miso is a 2.5D animated SVG), Supabase (optional schema only, not wired).

## Layout

- `src/lib` – parsing, matching, FIFO maths, stats, speech engine, IndexedDB store, connectors
- `src/app` – pages and `api/*` route handlers
- `src/data` – verified source list and the tracked-opportunity verification output
- `tests/unit`, `tests/e2e` – automated checks
- `db/schema.sql` – optional sync schema (unused by the app)
