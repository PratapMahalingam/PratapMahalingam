const $ = id => document.getElementById(id);
const store = { get: k => new Promise(r => chrome.storage.local.get(k, r)), set: o => new Promise(r => chrome.storage.local.set(o, r)) };
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let lastJobId = null;

async function api(path, body) {
  const { base, token } = await store.get(["base", "token"]);
  if (!base || !token) throw new Error("Set backend URL and token first");
  const r = await fetch(base + path, { method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`API ${r.status}`); return r.json();
}
async function pageData(tab) {
  const q = new URLSearchParams(location.search);
  if (q.get("pageJson")) return JSON.parse(q.get("pageJson"));            // test/manual hook: page data supplied explicitly
  try {                                                                    // real use: read the page the user is looking at (activeTab grant)
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => ({
      title: document.querySelector("h1")?.innerText || document.title, description: document.body.innerText.slice(0, 20000),
      jsonld_html: [...document.querySelectorAll('script[type="application/ld+json"]')].map(s => s.outerHTML).join("\n") }) });
    return res.result;
  } catch { return null; }
}
async function run() {
  const { base, token } = await store.get(["base", "token"]); $("base").value = base || ""; if (token) $("token").value = "••••••••";
  const q = new URLSearchParams(location.search);
  const tab = q.get("tabUrl") ? { url: q.get("tabUrl"), id: -1 } : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  const d = detectAts(tab.url || ""); const restricted = isRestricted(tab.url || "");
  $("tab").innerHTML = `<b>${restricted ? "Restricted job board" : d ? esc(d.ats) + " board: " + esc(d.board) : "Employer page"}</b>` + (restricted ? "<br>Not scraped. Data is read only from your own open tab; find the employer's own apply link." : d ? "<br>Detected only. Adapter support is listed in ATS_COVERAGE.md." : "");
  try {
    const page = await pageData(tab); const r = await api("/api/import-url", { url: tab.url, page });
    if (!r.ok) { $("out").innerHTML = `<p class="bad">${esc((r.notes || []).join(" "))}</p>`; return; }
    lastJobId = r.job_id; const ev = (r.evidence || [])[0];
    $("out").innerHTML = `<p><b>${esc(r.title)}</b><br>${esc(r.company)}</p><p><span class="tag">${esc(r.visa)}</span><span class="tag">${esc(r.relocation)}</span>${r.score != null ? `<span class="tag">match ${esc(r.score)}</span>` : ""}</p>` +
      (ev ? `<blockquote>“${esc(ev.quote)}”</blockquote>` : "") + `<p class="${r.eligible ? "ok" : "bad"}">${r.eligible ? "Passes every eligibility gate" : "Not eligible: " + esc((r.gate_failures || []).join("; "))}</p>` + (r.notes?.length ? `<p>${esc(r.notes.join(" "))}</p>` : "");
    $("actions").hidden = !r.eligible && r.tier == null;
  } catch (e) { $("out").innerHTML = `<p class="bad">${esc(e.message)}</p>`; }
}
$("save").onclick = async () => { const t = $("token").value; const o = { base: $("base").value.replace(/\/$/, "") }; if (t && !t.startsWith("•")) o.token = t; await store.set(o); run(); };
$("start").onclick = async () => { try { const r = await api("/api/applications", { job_id: lastJobId }); $("out").insertAdjacentHTML("beforeend", `<p class="ok">Shortlisted (application ${esc(r.id)}, state ${esc(r.state)}). Approve it in the app.</p>`); } catch (e) { $("out").insertAdjacentHTML("beforeend", `<p class="bad">${esc(e.message)}</p>`); } };
run();
