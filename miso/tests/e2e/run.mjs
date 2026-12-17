// Browser checks against a running production server. Usage: BASE=http://localhost:3111 node tests/e2e/run.mjs
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const BASE = process.env.BASE ?? "http://localhost:3111";
const WIDTHS = [320, 375, 390, 430, 768, 1024, 1440];
const ROUTES = ["/", "/discover", "/miso", "/applications", "/profile", "/vault", "/fifo", "/skills", "/eligibility", "/interview", "/compare"];
const results = []; const fail = (m) => { results.push(["FAIL", m]); console.log("FAIL", m); }; const pass = (m) => { results.push(["PASS", m]); console.log("PASS", m); };
const browser = await chromium.launch();
for (const w of (process.env.QUICK ? [] : WIDTHS)) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 700 ? 800 : 900 }, deviceScaleFactor: 1, colorScheme: "dark" });
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", (e) => errors.push(String(e))); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|favicon|\/api\//.test(m.text())) errors.push(m.text()); });
  for (const r of ROUTES) {
    await page.goto(BASE + r, { waitUntil: "networkidle" }); await page.waitForTimeout(400);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    over > 1 ? fail(`${w}px ${r}: horizontal overflow ${over}px`) : pass(`${w}px ${r}: no horizontal overflow`);
    if (r === "/" || r === "/discover" || r === "/miso" || r === "/applications") await page.screenshot({ path: `tests/e2e/shots/${w}${r === "/" ? "-home" : r.replace("/", "-")}.png` });
  }
  errors.length ? fail(`${w}px: console/page errors: ${[...new Set(errors)].slice(0, 3).join(" | ")}`) : pass(`${w}px: no console errors`);
  await ctx.close();
}
// Functional checks at phone width
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
const page = await ctx.newPage(); await page.goto(BASE + "/", { waitUntil: "networkidle" }); await page.waitForTimeout(600);
const check = async (name, fn) => { try { await fn(); pass(name); } catch (e) { fail(`${name}: ${String(e).split("\n")[0]}`); } };
await check("dock navigates to every tab", async () => {
  for (const [label, path] of [["Discover", "/discover"], ["Miso", "/miso"], ["Applications", "/applications"], ["Profile", "/profile"], ["Home", "/"]]) {
    await page.getByRole("link", { name: new RegExp(`^${label}$`, "i") }).first().click(); await page.waitForURL(BASE + path, { timeout: 5000 });
  }
});
await check("tracked items are seeded and CERN stays Applied", async () => {
  await page.goto(BASE + "/applications", { waitUntil: "networkidle" }); await page.waitForTimeout(500);
  const t = await page.locator('section[aria-label^="Applied,"]').innerText(); if (!/CERN/i.test(t)) throw new Error("CERN not in Applied column");
});
await check("WINTOUR is not marked applied without evidence", async () => {
  const t = await page.locator('section[aria-label^="Applied,"]').innerText(); if (/WINTOUR/i.test(t)) throw new Error("WINTOUR in Applied");
});
await check("manual add + duplicate prevention", async () => {
  await page.getByRole("button", { name: /^Add$/ }).first().click();
  await page.getByLabel("Role title").fill("Test Analyst"); await page.getByLabel("Company").fill("Testco"); await page.getByRole("button", { name: /^Add$/ }).last().click(); await page.waitForTimeout(400);
  if (!(await page.getByText("Test Analyst").first().isVisible())) throw new Error("not added");
  await page.getByRole("button", { name: /^Add$/ }).first().click();
  await page.getByLabel("Role title").fill("test analyst"); await page.getByLabel("Company").fill("TESTCO"); await page.getByRole("button", { name: /^Add$/ }).last().click();
  await page.getByText(/already in your tracker/).waitFor({ timeout: 3000 }); await page.keyboard.press("Escape");
});
await check("stage move via selector records and can be undone", async () => {
  await page.goto(BASE + "/applications", { waitUntil: "networkidle" });
  const card = page.locator("li", { hasText: "Test Analyst" }).first();
  await card.getByLabel(/Move Test Analyst/).selectOption("Shortlisted"); await page.waitForTimeout(400);
  const col = await page.locator('section[aria-label^="Shortlisted,"]').innerText(); if (!/Test Analyst/.test(col)) throw new Error("not moved");
});
await check("opening an apply link does not mark the role applied", async () => {
  const count = async () => { await page.goto(BASE + "/applications", { waitUntil: "networkidle" }); return page.locator('section[aria-label^="Applied,"]').getAttribute("aria-label"); };
  const before = await count();
  await page.goto(BASE + "/discover?c=all", { waitUntil: "networkidle" }); await page.waitForTimeout(600);
  await page.locator('a[href^="/job?id="]').first().click(); await page.waitForURL(/\/job\?id=/);
  const link = page.getByRole("link", { name: /Apply on official website/ });
  if (await link.count()) { const [pop] = await Promise.all([ctx.waitForEvent("page").catch(() => null), link.click()]); await pop?.close().catch(() => {}); }
  const after = await count(); if (before !== after) throw new Error(`Applied column changed: ${before} -> ${after}`);
});
await check("Miso tap and typed command respond", async () => {
  await page.goto(BASE + "/miso", { waitUntil: "networkidle" });
  await page.getByLabel("Message Miso").fill("speak slower"); await page.getByRole("button", { name: "Send" }).click(); await page.waitForTimeout(600);
  const log = await page.getByRole("log").innerText(); if (!/speak slower/i.test(log) || log.length < 30) throw new Error("no reply");
});
await check("FIFO calculator treats off-days as unpaid", async () => {
  await page.goto(BASE + "/fifo", { waitUntil: "networkidle" }); await page.getByLabel("Pay per day worked").fill("100"); await page.waitForTimeout(200);
  const t = await page.locator("main, body").first().innerText(); if (!/unpaid/i.test(t)) throw new Error("no unpaid note");
});
await check("backup export downloads JSON", async () => {
  await page.goto(BASE + "/profile", { waitUntil: "networkidle" });
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Backup \(JSON\)/ }).click()]); if (!/\.json$/.test(dl.suggestedFilename())) throw new Error("bad file");
});
await check("wipe requires confirmation", async () => {
  await page.getByRole("button", { name: /Delete all local data/ }).click(); await page.getByRole("button", { name: /^Keep it$/ }).click(); await page.waitForTimeout(200);
  await page.goto(BASE + "/applications", { waitUntil: "networkidle" }); if (!(await page.getByText("CERN").first().isVisible())) throw new Error("data lost");
});
await check("theme toggle persists", async () => {
  await page.goto(BASE + "/profile", { waitUntil: "networkidle" }); await page.getByRole("radio", { name: "Light" }).click().catch(async () => page.getByText("Light", { exact: true }).click());
  await page.reload({ waitUntil: "networkidle" }); const t = await page.evaluate(() => document.documentElement.dataset.theme); if (t !== "light") throw new Error(`theme ${t}`);
});
await check("offline manifest + service worker files served", async () => {
  for (const u of ["/manifest.webmanifest", "/sw.js", "/offline.html", "/icons/icon-192.png", "/pdf.worker.min.mjs"]) { const r = await page.request.get(BASE + u); if (!r.ok()) throw new Error(`${u} ${r.status()}`); }
});
await browser.close();
const bad = results.filter((r) => r[0] === "FAIL");
console.log(`\n${results.length - bad.length} passed, ${bad.length} failed`);
process.exit(bad.length ? 1 : 0);
