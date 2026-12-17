// Re-checks the tracked list against official public job feeds and merges src/data/tracked-manual.json.
// Output: src/data/tracked.json (consumed on first run by the app). Run: npm run verify:tracked
import fs from "node:fs";
const today = new Date().toISOString();
const manual = JSON.parse(fs.readFileSync("src/data/tracked-manual.json", "utf8"));
const j = async (u) => { try { const r = await fetch(u, { signal: AbortSignal.timeout(15000) }); return r.ok ? r.json() : null; } catch { return null; } };

const feeds = {
  "greenhouse:cobblestoneenergy": async () => ((await j("https://boards-api.greenhouse.io/v1/boards/cobblestoneenergy/jobs?content=true"))?.jobs ?? null)?.map((x) => ({ externalId: String(x.id), title: x.title, locationText: x.location?.name ?? "", descriptionHtml: x.content ?? "", applyUrl: x.absolute_url, postedAt: x.first_published ?? x.updated_at })),
  "greenhouse:canonical": async () => ((await j("https://boards-api.greenhouse.io/v1/boards/canonical/jobs?content=true"))?.jobs ?? null)?.map((x) => ({ externalId: String(x.id), title: x.title, locationText: x.location?.name ?? "", descriptionHtml: x.content ?? "", applyUrl: x.absolute_url, postedAt: x.first_published ?? x.updated_at })),
  "greenhouse:alphasights": async () => ((await j("https://boards-api.greenhouse.io/v1/boards/alphasights/jobs?content=true"))?.jobs ?? null)?.map((x) => ({ externalId: String(x.id), title: x.title, locationText: x.location?.name ?? "", descriptionHtml: x.content ?? "", applyUrl: x.absolute_url, postedAt: x.first_published ?? x.updated_at })),
  "lever:kpler": async () => { const d = await j("https://api.lever.co/v0/postings/kpler?mode=json"); return Array.isArray(d) ? d.map((x) => ({ externalId: x.id, title: x.text, locationText: [x.categories?.location, ...(x.categories?.allLocations ?? [])].filter(Boolean).join(" | "), descriptionHtml: [x.description, ...(x.lists ?? []).map((l) => `<h3>${l.text}</h3>${l.content}`), x.additional].filter(Boolean).join("\n"), applyUrl: x.hostedUrl, postedAt: x.createdAt ? new Date(x.createdAt).toISOString() : undefined })) : null; },
  "ashby:trading212": async () => ((await j("https://api.ashbyhq.com/posting-api/job-board/trading212?includeCompensation=true"))?.jobs ?? null)?.map((x) => ({ externalId: x.id, title: x.title, locationText: [x.location, ...(x.secondaryLocations ?? []).map((l) => l.location)].filter(Boolean).join(" | "), descriptionHtml: x.descriptionHtml ?? "", applyUrl: x.applyUrl ?? x.jobUrl, postedAt: x.publishedAt })),
};
// requested title -> { feed id, regex that the live title must satisfy (all must match), optional location regex }
const jobs = [
  ["Cobblestone Energy Junior Market Analyst", "Cobblestone Energy", "greenhouse:cobblestoneenergy", [/market analyst/i]],
  ["Cobblestone Energy Junior Data Scientist", "Cobblestone Energy", "greenhouse:cobblestoneenergy", [/data scien/i]],
  ["ASML Data Analyst and Business Intelligence", "ASML"],
  ["Canonical Graduate Sales Development Representative", "Canonical", "greenhouse:canonical", [/graduate/i, /sales development|sdr/i]],
  ["Revolut Graduate Strategy and Operations Manager", "Revolut"],
  ["Revolut Graduate Applied AI Engineer", "Revolut"],
  ["AlphaSights Client Service Associate Dubai", "AlphaSights", "greenhouse:alphasights", [/client service/i], /dubai/i],
  ["Marriott Finance Admin Assistant", "Marriott"], ["Marriott Multi-Property Finance Officer", "Marriott"], ["Marriott Receiving Clerk", "Marriott"],
  ["Trading 212 Graduate Transfer Operations Analyst", "Trading 212", "ashby:trading212", [/transfer/i, /operations/i]],
  ["SmartestEnergy Graduate Trading Scheme", "SmartestEnergy"],
  ["Kpler Junior Data Quality Analyst", "Kpler", "lever:kpler", [/data quality/i]],
  ["Kpler Market Data Analyst Dry Bulk", "Kpler", "lever:kpler", [/market data analyst/i, /dry/i]],
  ["Kpler Vessel Particulars Data Analyst", "Kpler", "lever:kpler", [/vessel particulars/i]],
  ["Kpler Junior LNG Market Analyst", "Kpler", "lever:kpler", [/lng/i, /analyst/i]],
  ["Applied Compute Compute Analyst", "Applied Compute"],
  ["Compass Group FIFO Site Administrator Perth", "Compass Group"], ["Compass Group Site Administrator Darwin", "Compass Group"], ["Compass Group Site Administrator Kalgoorlie", "Compass Group"], ["Compass Group FIFO Utility All-rounder", "Compass Group"],
  ["Royal Caribbean Guest Services Officer", "Royal Caribbean"], ["Wood Offshore Material Management Specialist", "Wood"], ["NMDC Energy Offshore Material Coordinator", "NMDC Energy"], ["Citi Services Program Analyst Dubai", "Citi"],
];
const cache = {};
const out = [];
for (const [requested, company, feedId, res, locRe] of jobs) {
  const rec = { key: requested.toLowerCase().replace(/[^a-z0-9]+/g, "-"), requested, company, kind: "job", checkedAt: today };
  if (!feedId) { rec.verification = "no-public-feed"; rec.detail = `No public job-feed connector exists for ${company}'s own careers site. Open the official careers page and search for the title; MISO has not verified that this role is open.`; out.push(rec); continue; }
  cache[feedId] ??= await feeds[feedId]();
  const list = cache[feedId];
  if (!list) { rec.verification = "pending"; rec.detail = `Could not reach the ${feedId} feed on ${today.slice(0, 10)}. Try again.`; out.push(rec); continue; }
  const hit = list.find((x) => res.every((r) => r.test(x.title)) && (!locRe || locRe.test(x.locationText + x.title)));
  if (hit) { rec.verification = "verified-open"; rec.feedId = feedId; rec.feedJob = hit; rec.detail = `Closest live match on the employer's ${feedId.split(":")[0]} feed on ${today.slice(0, 10)}: “${hit.title}” (${hit.locationText || "location not stated"}). The title may differ from the role you tracked, so confirm it is the same one.`; rec.sourceUrl = hit.applyUrl; }
  else { rec.verification = "not-found-on-feed"; rec.feedId = feedId; rec.detail = `The employer's ${feedId.split(":")[0]} board was reachable on ${today.slice(0, 10)} (${list.length} openings) but no posting matched “${requested}”. It may be closed, renamed, or filled. Not confirmed either way.`; }
  out.push(rec);
}
const result = { generatedAt: today, jobs: out, manual: manual.items, manualVerifiedOn: manual.verifiedOn };
fs.writeFileSync("src/data/tracked.json", JSON.stringify(result, null, 2));
const tally = {}; for (const o of out) tally[o.verification] = (tally[o.verification] ?? 0) + 1;
console.log(tally); for (const o of out) console.log(o.verification.padEnd(18), o.requested, o.feedJob ? "→ " + o.feedJob.title + " | " + o.feedJob.locationText : "");
