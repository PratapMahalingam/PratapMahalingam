# Test results (last run: 17 Dec 2026, Linux container, headless Chromium)

| Check | Result |
|---|---|
| `tsc --noEmit` | clean |
| `eslint src --max-warnings=0` | clean |
| `vitest run` | 40 / 40 passed |
| `next build` | succeeded; 14 static pages + 6 API routes |
| `node tests/e2e/run.mjs` | 96 / 96 passed |

**E2E coverage:** 11 routes × 7 widths (320, 375, 390, 430, 768, 1024, 1440 px) checked for horizontal overflow and console errors; dock navigation; seeded tracked items (CERN stays *Applied*, WINTOUR is not); manual add and duplicate prevention; stage move; opening an official apply link leaves the Applied column unchanged; Miso typed command; FIFO "off-days unpaid" note; JSON backup download; wipe requires confirmation; theme persists after reload; manifest, service worker, offline page, icons and pdf worker are served.

**Bugs found and fixed by these checks:** page-wide horizontal overflow on phones; CSV formula-injection guard skipped for quoted cells; industry keywords matching inside words (275 false "maritime" tags); a "does not guarantee sponsorship" posting classed as sponsorship-confirmed; parsed nationality text treated as a hard failure; first-visit "new roles" counting everything; Tailwind padding overridden by an unlayered button reset.

**Not covered by automated tests:** real audio output or speech recognition, iOS Safari behaviour, PDF/DOCX parsing of real CVs, OpenAI chat/GPT-Live (no key), installing the PWA, and offline mode after a real install. Test these on your phone.
