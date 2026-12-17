// Probes candidate ATS board tokens against the live public APIs and writes src/data/sources.json
// containing ONLY boards that actually responded. Run: node scripts/probe-sources.mjs
import fs from "node:fs";
const C = {
  greenhouse: "canonical kpler alphasights trading212 revolut wise monzo stripe databricks datadog cloudflare coinbase anthropic deliveroo gocardless checkoutcom elastic marshmallow starlingbank ebury mollie bitpanda n26 taxfix planet spire iceye maxar windward xeneta chainalysis elliptic kaiko crusoe coreweave scaleai sylvera watershed persefoni cobblestoneenergy cobblestone smartestenergy octopusenergy flexpower enpal sunfire gridx tibber 1komma5 sennder flexport project44 veson signalgroup oceanbit thesignalgroup lseg bloomberg wintermute fireblocks anchorage ripple kraken gemini circle paxos nansen messari galaxy blockdaemon copper dydx uniswap okx bitfinex airwallex nium thunes rapyd paysafe checkout klarna sumup tide curve zopa lendable onfido sumsub veriff complyadvantage featurespace feedzai darktrace tessian cleo ocadoretail babylon quantexa faculty tractable peak huggingface cohere mistral perplexity openai deepmind weightsandbiases scale labelbox snorkelai appen telus cloudfactory invisible".split(" "),
  lever: "spire kayrros iceye planet orbitalinsight satellogic sofar xeneta windward elliptic kaiko sylvera pachama carbonplan palantir mistral weride tractable cleo ledgy bitpanda blockchain ripple binance crypto neo4j nium airwallex thunes zilch moonpay".split(" "),
  ashby: "appliedcompute applied-compute mercor crusoe lambda openai anthropic ramp deel notion linear vercel supabase cohere perplexity elevenlabs synthesia sylvera watershed persefoni kpler together-ai togetherai cerebras groq modal replit runway harvey decagon clay retool airtable mistral writer sierra glean scale-ai surge-ai surgeai invisible turing outlier micro1 handshake".split(" "),
  smartrecruiters: "ubisoft bosch visa mckinsey-company deloitte accenture sodexo ikea wsp skechers lvmh servicenow nielsen experian sanofi avanade capgemini hm atos randstad adecco idemia".split(" "),
  workable: "vivid nfon matrix42 huggingface-1 kpler cobblestone-energy sofar techmahindra wise".split(" "),
};
const ok = [];
async function j(url, init) { const r = await fetch(url, { ...init, signal: AbortSignal.timeout(12000) }); return r; }
async function probe(type, t) {
  try {
    if (type === "greenhouse") { const r = await j(`https://boards-api.greenhouse.io/v1/boards/${t}/jobs`); if (!r.ok) return; const d = await r.json(); const n = (d.jobs ?? []).length; let name = t; try { const b = await (await j(`https://boards-api.greenhouse.io/v1/boards/${t}`)).json(); name = b.name || t; } catch {} return { name, n }; }
    if (type === "lever") { const r = await j(`https://api.lever.co/v0/postings/${t}?mode=json`); if (!r.ok) return; const d = await r.json(); if (!Array.isArray(d)) return; return { name: t, n: d.length }; }
    if (type === "ashby") { const r = await j(`https://api.ashbyhq.com/posting-api/job-board/${t}`); if (!r.ok) return; const d = await r.json(); return { name: t, n: (d.jobs ?? []).length }; }
    if (type === "smartrecruiters") { const r = await j(`https://api.smartrecruiters.com/v1/companies/${t}/postings?limit=1`); if (!r.ok) return; const d = await r.json(); if (!d.totalFound) return; return { name: t, n: d.totalFound }; }
    if (type === "workable") { const r = await j(`https://apply.workable.com/api/v1/widget/accounts/${t}`); if (!r.ok) return; const d = await r.json(); return { name: d.name || t, n: (d.jobs ?? []).length }; }
  } catch { return; }
}
const tasks = [];
for (const [type, list] of Object.entries(C)) for (const t of [...new Set(list)]) tasks.push([type, t]);
let i = 0;
await Promise.all(Array.from({ length: 8 }, async () => { while (i < tasks.length) { const [type, t] = tasks[i++]; const r = await probe(type, t); if (r && r.n > 0) { ok.push({ id: `${type}:${t}`, type, token: t, company: r.name, enabled: true, jobsAtProbe: r.n }); console.log("OK", type, t, r.name, r.n); } } }));
// personio feeds mentioned in the network allowlist
for (const t of ["vivid", "nfon", "matrix42"]) for (const tld of ["de", "com"]) { try { const r = await j(`https://${t}.jobs.personio.${tld}/xml`); if (r.ok) { const x = await r.text(); const n = (x.match(/<position>/g) || []).length; if (n) { ok.push({ id: `personio:${t}`, type: "personio", token: t, company: t, enabled: true, jobsAtProbe: n }); console.log("OK personio", t, n); break; } } } catch {} }
ok.sort((a, b) => a.company.localeCompare(b.company));
fs.mkdirSync("src/data", { recursive: true });
fs.writeFileSync("src/data/sources.json", JSON.stringify({ probedAt: new Date().toISOString(), sources: ok }, null, 2));
console.log("TOTAL", ok.length);
